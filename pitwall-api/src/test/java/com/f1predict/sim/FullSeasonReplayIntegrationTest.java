package com.f1predict.sim;

import com.f1predict.f1data.client.OpenF1Client;
import com.f1predict.f1data.model.Session;
import com.f1predict.league.dto.CreateLeagueRequest;
import com.f1predict.league.service.LeagueService;
import com.f1predict.prediction.dto.SubmitPredictionRequest;
import com.f1predict.prediction.service.PredictionService;
import com.f1predict.scoring.model.LeagueStanding;
import com.f1predict.scoring.model.RaceScore;
import com.f1predict.scoring.repository.LeagueStandingRepository;
import com.f1predict.scoring.repository.RaceScoreRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Plays the whole recorded 2026 season (#193): three players with fixed
 * predictions in one league, the clock stepped race weekend by race weekend,
 * and every session's points and the final standings compared with
 * src/test/resources/sim/golden-2026.json. That file comes from
 * tools/sim/golden_standings.py, which scores the season on its own, without
 * the Java scoring code, so this catches scoring, locking and ingestion bugs.
 */
@SpringBootTest(properties = {
    "pitwall.sim.start=2026-02-23T09:00:00Z",
    "pitwall.results.initial-delay-ms=86400000"
})
@ActiveProfiles("sim")
@Testcontainers
class FullSeasonReplayIntegrationTest {

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @MockBean OpenF1Client openF1Client;
    @MockBean SimpMessagingTemplate simpMessagingTemplate;

    @Autowired SimulationService simulation;
    @Autowired ReplaySeason replay;
    @Autowired LeagueService leagueService;
    @Autowired PredictionService predictionService;
    @Autowired RaceScoreRepository raceScoreRepository;
    @Autowired LeagueStandingRepository standingRepository;

    @Test
    void wholeSeason_matchesTheIndependentlyComputedScores() throws Exception {
        JsonNode golden = new ObjectMapper().readTree(new ClassPathResource("sim/golden-2026.json").getInputStream());

        Map<String, UUID> players = new LinkedHashMap<>();
        for (String name : List.of("perfect", "grid", "static")) players.put(name, UUID.randomUUID());
        UUID leagueId = leagueService.createLeague(players.get("perfect"),
            new CreateLeagueRequest("Full Season League", "PUBLIC")).id();
        leagueService.joinLeague(players.get("grid"), leagueId, null);
        leagueService.joinLeague(players.get("static"), leagueId, null);

        // Everyone predicts the whole season before it starts.
        players.forEach((name, userId) -> golden.path("predictions").path(name).fields().forEachRemaining(e -> {
            String[] key = e.getKey().split("/");   // "2026-05/SPRINT"
            List<String> picks = new ArrayList<>();
            e.getValue().forEach(n -> picks.add(n.asText()));
            predictionService.submitPrediction(userId, key[0], new SubmitPredictionRequest(picks, key[1]));
        }));

        // Session by session: move past each sprint's and race's results and wait
        // for scoring before the next, as a real weekend (a day apart) would.
        int expectedScores = 0;
        for (int round = 1; round <= replay.races().size(); round++) {
            List<Session.SessionType> scored = replay.race(round).isSprintWeekend()
                ? List.of(Session.SessionType.SPRINT, Session.SessionType.RACE)
                : List.of(Session.SessionType.RACE);
            for (Session.SessionType type : scored) {
                Instant results = ReplayF1Feed.sessionStart(replay.race(round), type)
                    .plus(ReplayF1Feed.publicationDelay(type)).plus(Duration.ofMinutes(2));
                simulation.moveTo(results);
                expectedScores += players.size();
                awaitScores(leagueId, expectedScores, round);
            }
        }

        // Every session, every player, to the point.
        Map<String, Integer> actual = new HashMap<>();
        Map<UUID, String> nameOf = new HashMap<>();
        players.forEach((name, id) -> nameOf.put(id, name));
        for (RaceScore s : raceScoreRepository.findByLeagueId(leagueId)) {
            actual.put(nameOf.get(s.getUserId()) + " " + s.getRaceId() + "/" + s.getSessionType(), s.getTotalPoints());
        }
        Map<String, Integer> expected = new HashMap<>();
        golden.path("scores").fields().forEachRemaining(p -> p.getValue().fields().forEachRemaining(
            e -> expected.put(p.getKey() + " " + e.getKey(), e.getValue().asInt())));
        assertThat(actual).isEqualTo(expected);

        // And the league table (standings update after the last score is stored).
        Map<String, Integer> expectedTable = new HashMap<>();
        golden.path("totals").fields().forEachRemaining(e -> expectedTable.put(e.getKey(), e.getValue().asInt()));
        Instant until = Instant.now().plusSeconds(30);
        Map<String, Integer> table = table(leagueId, nameOf);
        while (!table.equals(expectedTable) && Instant.now().isBefore(until)) {
            Thread.sleep(200);
            table = table(leagueId, nameOf);
        }
        assertThat(table).isEqualTo(expectedTable);
        assertThat(standingRepository.findByLeagueIdOrderByRankAsc(leagueId))
            .extracting(st -> nameOf.get(st.getUserId()))
            .containsExactly("perfect", "grid", "static");
    }

    private Map<String, Integer> table(UUID leagueId, Map<UUID, String> nameOf) {
        Map<String, Integer> table = new HashMap<>();
        for (LeagueStanding st : standingRepository.findByLeagueIdOrderByRankAsc(leagueId)) {
            table.put(nameOf.get(st.getUserId()), st.getTotalPoints());
        }
        return table;
    }

    private void awaitScores(UUID leagueId, int expected, int round) throws InterruptedException {
        Instant until = Instant.now().plusSeconds(60);
        int found = raceScoreRepository.findByLeagueId(leagueId).size();
        while (found < expected && Instant.now().isBefore(until)) {
            Thread.sleep(200);
            found = raceScoreRepository.findByLeagueId(leagueId).size();
        }
        assertThat(found).as("scores after round %d", round).isEqualTo(expected);
    }
}
