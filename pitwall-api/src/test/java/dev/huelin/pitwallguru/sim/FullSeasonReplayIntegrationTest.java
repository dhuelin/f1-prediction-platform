package dev.huelin.pitwallguru.sim;

import dev.huelin.pitwallguru.f1data.client.OpenF1Client;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.league.dto.CreateLeagueRequest;
import dev.huelin.pitwallguru.league.service.LeagueService;
import dev.huelin.pitwallguru.prediction.dto.SubmitPredictionRequest;
import dev.huelin.pitwallguru.prediction.service.PredictionService;
import dev.huelin.pitwallguru.scoring.model.LeagueStanding;
import dev.huelin.pitwallguru.scoring.model.RaceScore;
import dev.huelin.pitwallguru.scoring.repository.LeagueStandingRepository;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.postgresql.PostgreSQLContainer;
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
import static org.assertj.core.api.Assertions.assertThatThrownBy;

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
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @MockitoBean OpenF1Client openF1Client;
    @MockitoBean SimpMessagingTemplate simpMessagingTemplate;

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
        players.forEach((name, userId) -> golden.path("predictions").path(name).properties().forEach(e -> {
            String[] key = e.getKey().split("/");   // "2026-05/SPRINT"
            List<String> picks = new ArrayList<>();
            e.getValue().forEach(n -> picks.add(n.asText()));
            predictionService.submitPrediction(userId, key[0], new SubmitPredictionRequest(picks, key[1]));
        }));

        // Session by session: move past each sprint's and race's results and wait
        // for scoring before the next, as a real weekend (a day apart) would.
        int expectedScores = 0;
        UUID latecomer = UUID.randomUUID();
        int latecomerCatchUp = 0;
        for (int round = 1; round <= replay.races().size(); round++) {
            if (round == LATECOMER_FROM) {
                // #192: someone joins mid-season and predicts like "perfect" from here on.
                leagueService.joinLeague(latecomer, leagueId, null);
                // #203: they join with the league's average points so far.
                latecomerCatchUp = leagueService.getMembers(leagueId).stream()
                    .filter(m -> m.userId().equals(latecomer))
                    .mapToInt(m -> m.catchUpPoints()).findFirst().orElseThrow();
                Map<String, Integer> before = new HashMap<>();
                golden.path("scores").properties().forEach(p -> p.getValue().properties().forEach(e -> {
                    if (roundOf(e.getKey()) < LATECOMER_FROM) before.merge(p.getKey(), e.getValue().asInt(), Integer::sum);
                }));
                double goldenAverage = before.values().stream().mapToInt(Integer::intValue).average().orElse(0);
                assertThat((double) latecomerCatchUp).isCloseTo(goldenAverage, org.assertj.core.data.Offset.offset(1.0));
                golden.path("predictions").path("perfect").properties().forEach(e -> {
                    if (roundOf(e.getKey()) < LATECOMER_FROM) return;
                    List<String> picks = new ArrayList<>();
                    e.getValue().forEach(n -> picks.add(n.asText()));
                    String[] key = e.getKey().split("/");
                    predictionService.submitPrediction(latecomer, key[0], new SubmitPredictionRequest(picks, key[1]));
                });
            }
            if (round == DEADLINE_ROUND) checkDeadlineToTheSecond(round);
            List<Session.SessionType> scored = replay.race(round).isSprintWeekend()
                ? List.of(Session.SessionType.SPRINT, Session.SessionType.RACE)
                : List.of(Session.SessionType.RACE);
            for (Session.SessionType type : scored) {
                // resultsAt includes the late weekend in sim/2026-edits.json.
                Instant results = replay.resultsAt(round, type).plus(Duration.ofMinutes(2));
                simulation.moveTo(results);
                expectedScores += players.size() + (round >= LATECOMER_FROM ? 1 : 0);
                awaitScores(leagueId, expectedScores, round);
            }
        }

        // Every session, every player, to the point.
        Map<String, Integer> actual = new HashMap<>();
        Map<UUID, String> nameOf = new HashMap<>();
        players.forEach((name, id) -> nameOf.put(id, name));
        Map<String, Integer> latecomerActual = new HashMap<>();
        for (RaceScore s : raceScoreRepository.findByLeagueId(leagueId)) {
            String session = s.getRaceId() + "/" + s.getSessionType();
            // The cancelled race is scored 0 and marked; the red-flagged one is marked half points.
            assertThat(s.isCancelled()).as("cancelled flag of %s", session).isEqualTo(s.getRaceId().equals("2026-06"));
            assertThat(s.isPartialDistance()).as("half-points flag of %s", session).isEqualTo(s.getRaceId().equals("2026-14"));
            if (s.getUserId().equals(latecomer)) {
                latecomerActual.put(session, s.getTotalPoints());
                continue;
            }
            actual.put(nameOf.get(s.getUserId()) + " " + s.getRaceId() + "/" + s.getSessionType(), s.getTotalPoints());
        }
        Map<String, Integer> expected = new HashMap<>();
        golden.path("scores").properties().forEach(p -> p.getValue().properties().forEach(
            e -> expected.put(p.getKey() + " " + e.getKey(), e.getValue().asInt())));
        assertThat(actual).isEqualTo(expected);
        // The latecomer has scores only from the round they joined, the same as "perfect".
        Map<String, Integer> latecomerExpected = new HashMap<>();
        golden.path("scores").path("perfect").properties().forEach(e -> {
            if (roundOf(e.getKey()) >= LATECOMER_FROM) latecomerExpected.put(e.getKey(), e.getValue().asInt());
        });
        assertThat(latecomerActual).isEqualTo(latecomerExpected);

        // And the league table (standings update after the last score is stored).
        Map<String, Integer> expectedTable = new HashMap<>();
        golden.path("totals").properties().forEach(e -> expectedTable.put(e.getKey(), e.getValue().asInt()));
        nameOf.put(latecomer, "latecomer");
        expectedTable.put("latecomer",
            latecomerExpected.values().stream().mapToInt(Integer::intValue).sum() + latecomerCatchUp);
        Instant until = Instant.now().plusSeconds(30);
        Map<String, Integer> table = table(leagueId, nameOf);
        while (!table.equals(expectedTable) && Instant.now().isBefore(until)) {
            Thread.sleep(200);
            table = table(leagueId, nameOf);
        }
        assertThat(table).isEqualTo(expectedTable);
        assertThat(standingRepository.findByLeagueIdOrderByRankAsc(leagueId))
            .extracting(st -> nameOf.get(st.getUserId()))
            .containsExactly("perfect", "latecomer", "grid", "static");
    }

    static final int LATECOMER_FROM = 11;
    static final int DEADLINE_ROUND = 13;

    static int roundOf(String sessionKey) {   // "2026-05/SPRINT" -> 5
        return Integer.parseInt(sessionKey.substring(5, 7));
    }

    /** #192: a prediction one second before qualifying starts counts; one second after is refused. */
    private void checkDeadlineToTheSecond(int round) {
        String raceId = "2026-" + String.format("%02d", round);
        Instant deadline = ReplayF1Feed.sessionStart(replay.race(round), Session.SessionType.QUALIFYING);
        List<String> picks = new ArrayList<>();
        replay.resultsOf(round - 1, Session.SessionType.RACE).stream().limit(10)
            .forEach(r -> picks.add(r.driver().code()));

        simulation.moveTo(deadline.minusSeconds(1));
        predictionService.submitPrediction(UUID.randomUUID(), raceId, new SubmitPredictionRequest(picks, "RACE"));

        simulation.moveTo(deadline.plusSeconds(1));
        assertThatThrownBy(() -> predictionService.submitPrediction(UUID.randomUUID(), raceId,
            new SubmitPredictionRequest(picks, "RACE")))
            .isInstanceOf(IllegalStateException.class).hasMessageContaining("deadline");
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
