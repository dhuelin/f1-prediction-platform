package dev.huelin.pitwallguru.sim;

import dev.huelin.pitwallguru.auth.model.User;
import dev.huelin.pitwallguru.auth.repository.UserRepository;
import dev.huelin.pitwallguru.f1data.client.OpenF1Client;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.league.dto.CreateLeagueRequest;
import dev.huelin.pitwallguru.league.service.LeagueService;
import dev.huelin.pitwallguru.prediction.dto.SubmitPredictionRequest;
import dev.huelin.pitwallguru.prediction.service.PredictionService;
import dev.huelin.pitwallguru.scoring.model.RaceScore;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Steps the replay through the first sprint weekend with the simulation
 * controls (#190), as a tester on the test environment would, and checks that
 * both the sprint and the race get scored. Also: only admins may drive it.
 */
@SpringBootTest(properties = {
    "pitwall.sim.start=2026-03-02T09:00:00Z",
    "pitwall.sim.admins=00000000-0000-0000-0000-00000000ad01",
    "pitwall.sim.admin-emails=Tester@Pitwall.example",
    "pitwall.results.initial-delay-ms=86400000"
})
@ActiveProfiles("sim")
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers
class SimulationControlIntegrationTest {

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

    @Autowired MockMvc mockMvc;
    @Autowired SimulationService simulation;
    @Autowired ReplaySeason replay;
    @Autowired LeagueService leagueService;
    @Autowired PredictionService predictionService;
    @Autowired RaceScoreRepository raceScoreRepository;
    @Autowired UserRepository userRepository;

    static final String ADMIN = "00000000-0000-0000-0000-00000000ad01";

    @Test
    void controls_areForAdminsOnly() throws Exception {
        mockMvc.perform(post("/sim/advance").header("X-User-Id", UUID.randomUUID().toString()))
            .andExpect(status().isForbidden());
        // Anyone signed in may read the clock, so a tester's app can follow it.
        mockMvc.perform(get("/sim/state").header("X-User-Id", UUID.randomUUID().toString()))
            .andExpect(status().isOk());
        mockMvc.perform(get("/sim/state").header("X-User-Id", ADMIN))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.season").value(2026));
        // The clock only moves forward.
        mockMvc.perform(post("/sim/clock").param("at", "2020-01-01T00:00:00Z").header("X-User-Id", ADMIN))
            .andExpect(status().isBadRequest());
    }

    @Test
    void controls_areForAdminEmailsToo_onceTheAccountExists() throws Exception {
        User tester = new User();
        tester.setEmail("tester@pitwall.example");
        tester.setUsername("simtester");
        tester.setPasswordHash("x");
        UUID id = userRepository.save(tester).getId();
        mockMvc.perform(post("/sim/auto").param("seconds", "0").header("X-User-Id", id.toString()))
            .andExpect(status().isOk());

        User other = new User();
        other.setEmail("other@pitwall.example");
        other.setUsername("simother");
        other.setPasswordHash("x");
        UUID otherId = userRepository.save(other).getId();
        mockMvc.perform(post("/sim/auto").param("seconds", "0").header("X-User-Id", otherId.toString()))
            .andExpect(status().isForbidden());
    }

    @Test
    void steppingThroughASprintWeekend_scoresSprintAndRace() throws Exception {
        UUID carol = UUID.randomUUID();
        UUID leagueId = leagueService.createLeague(carol, new CreateLeagueRequest("Sprint League", "PUBLIC")).id();

        List<String> sprintTop = top(2, Session.SessionType.SPRINT);
        List<String> raceTop = top(2, Session.SessionType.RACE);
        predictionService.submitPrediction(carol, "2026-02", new SubmitPredictionRequest(sprintTop, "SPRINT"));
        predictionService.submitPrediction(carol, "2026-02", new SubmitPredictionRequest(raceTop, "RACE"));

        // Step milestone by milestone until round 2's race results are out.
        Instant raceResults = ReplayF1Feed.sessionStart(replay.race(2), Session.SessionType.RACE)
            .plus(ReplayF1Feed.publicationDelay(Session.SessionType.RACE));
        int steps = 0;
        while (simulation.state().now().isBefore(raceResults) && steps++ < 50) {
            simulation.advance();
        }

        List<RaceScore> scores = awaitScores(carol, leagueId, 2);
        assertThat(scores).extracting(RaceScore::getSessionType).containsExactlyInAnyOrder("SPRINT", "RACE");
        assertThat(scores).allMatch(s -> s.getRaceId().equals("2026-02") && s.getTopNPoints() > 0);
    }

    private List<String> top(int round, Session.SessionType type) {
        return replay.resultsOf(round, type).stream().limit(10).map(r -> r.driver().code()).toList();
    }

    private List<RaceScore> awaitScores(UUID user, UUID league, int expected) throws InterruptedException {
        Instant until = Instant.now().plusSeconds(20);
        List<RaceScore> scores = raceScoreRepository.findByUserIdAndLeagueId(user, league);
        while (scores.size() < expected && Instant.now().isBefore(until)) {
            Thread.sleep(200);
            scores = raceScoreRepository.findByUserIdAndLeagueId(user, league);
        }
        return scores;
    }
}
