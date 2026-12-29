package dev.huelin.pitwallguru.sim;

import dev.huelin.pitwallguru.f1data.client.OpenF1Client;
import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.repository.DriverRepository;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import dev.huelin.pitwallguru.f1data.service.ResultIngestionService;
import dev.huelin.pitwallguru.league.dto.CreateLeagueRequest;
import dev.huelin.pitwallguru.league.service.LeagueService;
import dev.huelin.pitwallguru.prediction.dto.SubmitPredictionRequest;
import dev.huelin.pitwallguru.prediction.repository.PredictionRepository;
import dev.huelin.pitwallguru.prediction.service.PredictionService;
import dev.huelin.pitwallguru.scoring.model.RaceScore;
import dev.huelin.pitwallguru.scoring.repository.LeagueStandingRepository;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.postgresql.PostgreSQLContainer;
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
    "pitwall.sim.season=2026",
    "pitwall.sim.start=2026-03-02T09:00:00Z",
    // The test drives ingestion itself; the scheduled poll must not run in between.
    "pitwall.results.initial-delay-ms=86400000"
})
@ActiveProfiles("sim")
@Testcontainers
class SeasonReplayIntegrationTest {

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    // No live OpenF1 calls and no WebSocket broadcasts.
    @MockitoBean OpenF1Client openF1Client;
    @MockitoBean SimpMessagingTemplate simpMessagingTemplate;

    @Autowired SimulationClock clock;
    @Autowired ReplaySeason replay;
    @Autowired RaceRepository raceRepository;
    @Autowired DriverRepository driverRepository;
    @Autowired LeagueService leagueService;
    @Autowired PredictionService predictionService;
    @Autowired PredictionRepository predictionRepository;
    @Autowired ResultIngestionService ingestion;
    @Autowired dev.huelin.pitwallguru.integration.f1data.F1DataClient f1DataClient;
    @Autowired RaceScoreRepository raceScoreRepository;
    @Autowired LeagueStandingRepository standingRepository;

    @Test
    void openingRound_isPredictedLockedAndScored() throws Exception {
        // Loaded at startup from the recording, as a fresh test environment would be.
        assertThat(raceRepository.findBySeason(2026)).hasSize(23);
        assertThat(driverRepository.findBySeason(2026)).hasSizeGreaterThanOrEqualTo(22);
        Race opener = raceRepository.findById("2026-01").orElseThrow();
        assertThat(opener.getQualifyingDeadline()).isNotNull();

        // Round 2 is a sprint weekend: sprint predictions close at sprint qualifying,
        // which is before the sprint and well before Grand Prix qualifying.
        Race china = raceRepository.findById("2026-02").orElseThrow();
        Instant sprintDeadline = f1DataClient.getPredictionDeadline("2026-02", "SPRINT");
        assertThat(sprintDeadline).isEqualTo(ReplayF1Feed.sessionStart(replay.race(2),
            dev.huelin.pitwallguru.f1data.model.Session.SessionType.SPRINT_SHOOTOUT));
        assertThat(sprintDeadline).isBefore(china.getQualifyingDeadline());
        assertThat(f1DataClient.getPredictionDeadline("2026-02", "RACE")).isEqualTo(china.getQualifyingDeadline());

        UUID alice = UUID.randomUUID();
        UUID bob = UUID.randomUUID();
        UUID leagueId = leagueService.createLeague(alice, new CreateLeagueRequest("Replay League", "PUBLIC")).id();
        leagueService.joinLeague(bob, leagueId, null);

        // The real top 10 of the 2026 opener, in order: Alice gets them all right.
        List<String> top10 = replay.resultsOf(1, dev.huelin.pitwallguru.f1data.model.Session.SessionType.RACE)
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
