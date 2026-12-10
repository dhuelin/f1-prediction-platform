package com.f1predict.sim;

import com.f1predict.f1data.client.OpenF1Client;
import com.f1predict.f1data.model.Race;
import com.f1predict.f1data.repository.DriverRepository;
import com.f1predict.f1data.repository.RaceRepository;
import com.f1predict.f1data.service.ResultIngestionService;
import com.f1predict.league.dto.CreateLeagueRequest;
import com.f1predict.league.service.LeagueService;
import com.f1predict.prediction.dto.SubmitPredictionRequest;
import com.f1predict.prediction.repository.PredictionRepository;
import com.f1predict.prediction.service.PredictionService;
import com.f1predict.scoring.model.RaceScore;
import com.f1predict.scoring.repository.LeagueStandingRepository;
import com.f1predict.scoring.repository.RaceScoreRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Plays the opening round of the recorded 2026 season through the real code
 * path: calendar and drivers from the replay feed, a prediction before the
 * deadline, the clock moved past the race, results ingested, predictions
 * locked, the league scored. The full-season version with golden standings is
 * issue #193.
 */
@SpringBootTest(properties = {
    "pitwall.sim.enabled=true",
    "pitwall.sim.season=2026",
    "pitwall.sim.start=2026-03-02T09:00:00Z"
})
@Testcontainers
class SeasonReplayIntegrationTest {

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    // No live OpenF1 calls and no WebSocket broadcasts.
    @MockBean OpenF1Client openF1Client;
    @MockBean SimpMessagingTemplate simpMessagingTemplate;

    @Autowired SimulationClock clock;
    @Autowired ReplaySeason replay;
    @Autowired RaceRepository raceRepository;
    @Autowired DriverRepository driverRepository;
    @Autowired LeagueService leagueService;
    @Autowired PredictionService predictionService;
    @Autowired PredictionRepository predictionRepository;
    @Autowired ResultIngestionService ingestion;
    @Autowired RaceScoreRepository raceScoreRepository;
    @Autowired LeagueStandingRepository standingRepository;

    @Test
    void openingRound_isPredictedLockedAndScored() throws Exception {
        // Loaded at startup from the recording, as a fresh test environment would be.
        assertThat(raceRepository.findBySeason(2026)).hasSize(23);
        assertThat(driverRepository.findBySeason(2026)).hasSizeGreaterThanOrEqualTo(22);
        Race opener = raceRepository.findById("2026-01").orElseThrow();
        assertThat(opener.getQualifyingDeadline()).isNotNull();

        UUID alice = UUID.randomUUID();
        UUID bob = UUID.randomUUID();
        UUID leagueId = leagueService.createLeague(alice, new CreateLeagueRequest("Replay League", "PUBLIC")).id();
        leagueService.joinLeague(bob, leagueId, null);

        // The real top 10 of the 2026 opener, in order: Alice gets them all right.
        List<String> top10 = replay.resultsOf(1, com.f1predict.f1data.model.Session.SessionType.RACE)
            .stream().limit(10).map(r -> r.driver().code()).toList();
        predictionService.submitPrediction(alice, "2026-01", new SubmitPredictionRequest(top10, "RACE"));

        // Bob is too late: qualifying has started.
        clock.setTo(opener.getQualifyingDeadline().plusSeconds(60));
        assertThatThrownBy(() -> predictionService.submitPrediction(bob, "2026-01",
                new SubmitPredictionRequest(top10, "RACE")))
            .isInstanceOf(IllegalStateException.class);

        // Sunday evening: qualifying and race results are both published.
        clock.setTo(opener.getRaceDate().plus(Duration.ofHours(3)));
        assertThat(ingestion.closeFinishedSessions()).isGreaterThanOrEqualTo(2);

        List<RaceScore> scores = await(() -> raceScoreRepository.findByUserIdAndLeagueId(alice, leagueId));
        assertThat(scores).hasSize(1);
        assertThat(scores.get(0).getRaceId()).isEqualTo("2026-01");
        assertThat(scores.get(0).getTopNPoints()).isPositive();
        assertThat(predictionRepository.findByRaceIdAndSessionType("2026-01", "RACE"))
            .allMatch(p -> p.isLocked());
        assertThat(await(() -> standingRepository.findAll().stream()
            .filter(s -> s.getLeagueId().equals(leagueId)).toList())).isNotEmpty();

        // Running the poll again changes nothing: every session is closed once.
        assertThat(ingestion.closeFinishedSessions()).isZero();
    }

    /** Scoring runs on async listeners; wait for its result. */
    private static <T> List<T> await(Supplier<List<T>> query) throws InterruptedException {
        Instant until = Instant.now().plusSeconds(20);
        List<T> result = query.get();
        while (result.isEmpty() && Instant.now().isBefore(until)) {
            Thread.sleep(200);
            result = query.get();
        }
        return result;
    }
}
