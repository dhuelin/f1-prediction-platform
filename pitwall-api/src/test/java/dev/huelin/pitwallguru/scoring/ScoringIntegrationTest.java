package dev.huelin.pitwallguru.scoring;

import dev.huelin.pitwallguru.scoring.dto.*;
import dev.huelin.pitwallguru.scoring.model.LeagueStanding;
import dev.huelin.pitwallguru.scoring.model.RaceScore;
import dev.huelin.pitwallguru.scoring.repository.LeagueStandingRepository;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import dev.huelin.pitwallguru.scoring.service.ScoringOrchestrator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
// The edge filter (JWT -> X-User-Id) runs in front of the app in production;
// these tests call the controllers as it would, with X-User-Id already set.
// EdgeFilterTest covers the filter itself.
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers
class ScoringIntegrationTest {

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired MockMvc mockMvc;
    @Autowired RaceScoreRepository raceScoreRepository;
    @Autowired LeagueStandingRepository standingRepository;
    // These tests use made-up league ids; access rules are stubbed per test.
    @MockitoBean dev.huelin.pitwallguru.scoring.internal.LeagueLookup leagueLookup;

    // We test the scoring engines directly rather than via the full orchestrator
    // (which requires live Prediction/League services) — unit tests cover the engines.
    // Here we test the REST endpoints and repository layer.

    private final UUID userId1 = UUID.randomUUID();
    private final UUID userId2 = UUID.randomUUID();
    private final UUID leagueId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        standingRepository.deleteAll();
        raceScoreRepository.deleteAll();
        org.mockito.Mockito.when(leagueLookup.canView(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any()))
            .thenReturn(true);
    }

    @Test
    void getBalance_noScores_returnsZero() throws Exception {
        mockMvc.perform(get("/scores/balance/" + userId1 + "/leagues/" + leagueId).header("X-User-Id", userId1))
            .andExpect(status().isOk())
            .andExpect(content().string("0"));
    }

    @Test
    void getBalance_withScores_returnsSum() throws Exception {
        RaceScore s1 = score(userId1, leagueId, "2026-01", "RACE", 25, 10);
        RaceScore s2 = score(userId1, leagueId, "2026-02", "RACE", 15, 5);
        raceScoreRepository.saveAll(List.of(s1, s2));

        mockMvc.perform(get("/scores/balance/" + userId1 + "/leagues/" + leagueId).header("X-User-Id", userId1))
            .andExpect(status().isOk())
            .andExpect(content().string("55")); // 35 + 20
    }

    @Test
    void getStandings_orderedByRank() throws Exception {
        LeagueStanding ls1 = standing(userId1, leagueId, 100, 1);
        LeagueStanding ls2 = standing(userId2, leagueId, 80, 2);
        standingRepository.saveAll(List.of(ls1, ls2));

        mockMvc.perform(get("/scores/leagues/" + leagueId + "/standings").header("X-User-Id", userId1))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].totalPoints").value(100))
            .andExpect(jsonPath("$[0].rank").value(1))
            .andExpect(jsonPath("$[1].totalPoints").value(80))
            .andExpect(jsonPath("$[1].rank").value(2));
    }

    @Test
    void getStandings_carriesLastRoundPointsAndPlacesGained() throws Exception {
        standingRepository.saveAll(List.of(
            standing(userId1, leagueId, 30, 1),
            standing(userId2, leagueId, 25, 2)));
        raceScoreRepository.saveAll(List.of(
            score(userId1, leagueId, "2026-01", "RACE", 10, 0),
            score(userId2, leagueId, "2026-01", "RACE", 20, 0),
            score(userId1, leagueId, "2026-02", "RACE", 15, 5),
            score(userId2, leagueId, "2026-02", "RACE", 5, 0)));

        mockMvc.perform(get("/scores/leagues/" + leagueId + "/standings").header("X-User-Id", userId1))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].lastRoundPoints").value(20))
            .andExpect(jsonPath("$[0].rankChange").value(1))
            .andExpect(jsonPath("$[1].lastRoundPoints").value(5))
            .andExpect(jsonPath("$[1].rankChange").value(-1));
    }

    @Test
    void getAveragePoints_computedFromStandings() throws Exception {
        standingRepository.saveAll(List.of(
            standing(userId1, leagueId, 100, 1),
            standing(userId2, leagueId, 60, 2)
        ));

        mockMvc.perform(get("/scores/leagues/" + leagueId + "/average-points").header("X-User-Id", userId1))
            .andExpect(status().isOk())
            .andExpect(content().string("80"));
    }

    @Test
    void getBalance_ofAnotherUser_returns403() throws Exception {
        mockMvc.perform(get("/scores/balance/" + userId1 + "/leagues/" + leagueId).header("X-User-Id", userId2))
            .andExpect(status().isForbidden());
    }

    @Test
    void standingsAndAverage_ofPrivateLeague_returns403ToNonMember() throws Exception {
        org.mockito.Mockito.when(leagueLookup.canView(leagueId, userId2)).thenReturn(false);
        mockMvc.perform(get("/scores/leagues/" + leagueId + "/standings").header("X-User-Id", userId2))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/scores/leagues/" + leagueId + "/average-points").header("X-User-Id", userId2))
            .andExpect(status().isForbidden());
    }

    @Test
    void myRaceScores_onlyMine_perRace() throws Exception {
        UUID league2 = UUID.randomUUID();
        raceScoreRepository.saveAll(List.of(
            score(userId1, leagueId, "2026-01", "RACE", 25, 10),
            score(userId1, league2, "2026-01", "RACE", 20, 0),
            score(userId1, leagueId, "2026-02", "RACE", 15, 5),
            score(userId2, leagueId, "2026-01", "RACE", 99, 0)));

        mockMvc.perform(get("/scores/me/races").header("X-User-Id", userId1))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(3))
            .andExpect(jsonPath("$[?(@.totalPoints == 99)]").isEmpty());

        mockMvc.perform(get("/scores/races/2026-01/me").header("X-User-Id", userId1))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[?(@.leagueId == '" + leagueId + "')].totalPoints").value(35))
            .andExpect(jsonPath("$[?(@.leagueId == '" + league2 + "')].topNPoints").value(20));
    }

    @Test
    void myLeagueTotals_onePerLeague_withTheSizeOfEachTable() throws Exception {
        UUID league2 = UUID.randomUUID();
        standingRepository.saveAll(List.of(
            standing(userId1, leagueId, 40, 2), standing(userId2, leagueId, 50, 1), standing(userId1, league2, 7, 1)));

        mockMvc.perform(get("/scores/me/leagues").header("X-User-Id", userId1))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[?(@.leagueId == '" + leagueId + "' && @.totalPoints == 40 && @.rank == 2 && @.players == 2)]").isNotEmpty())
            .andExpect(jsonPath("$[?(@.leagueId == '" + league2 + "' && @.totalPoints == 7 && @.players == 1)]").isNotEmpty());
    }

    @Test
    void lastRound_isTheLatestScoredRace_and204BeforeAny() throws Exception {
        org.mockito.Mockito.when(leagueLookup.leaguesOf(java.util.Set.of(userId1))).thenReturn(java.util.Set.of(leagueId));
        mockMvc.perform(get("/scores/me/last-round").header("X-User-Id", userId1))
            .andExpect(status().isNoContent());

        raceScoreRepository.saveAll(List.of(
            score(userId1, leagueId, "2026-01", "RACE", 25, 10),
            score(userId1, leagueId, "2026-02", "RACE", 15, 5),
            score(userId2, leagueId, "2026-02", "RACE", 30, 0)));

        mockMvc.perform(get("/scores/me/last-round").header("X-User-Id", userId1))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.raceId").value("2026-02"))
            .andExpect(jsonPath("$.leagues[0].points").value(20))
            .andExpect(jsonPath("$.leagues[0].rank").value(2))
            .andExpect(jsonPath("$.leagues[0].average").value(25))
            .andExpect(jsonPath("$.leagues[0].best").value(30));
    }

    @Test
    void lastRound_waitsForTheGrandPrix_andSkipsACancelledWeekend() throws Exception {
        org.mockito.Mockito.when(leagueLookup.leaguesOf(java.util.Set.of(userId1))).thenReturn(java.util.Set.of(leagueId));
        RaceScore cancelled = score(userId1, leagueId, "2026-03", "RACE", 0, 0);
        cancelled.setCancelled(true);
        raceScoreRepository.saveAll(List.of(
            score(userId1, leagueId, "2026-02", "RACE", 15, 5),
            cancelled,
            score(userId1, leagueId, "2026-04", "SPRINT", 8, 0)));
        mockMvc.perform(get("/scores/me/last-round").header("X-User-Id", userId1))
            .andExpect(jsonPath("$.raceId").value("2026-02"));

        // The sprint was scored, then the Grand Prix was cancelled: the weekend is over.
        RaceScore noRace = score(userId1, leagueId, "2026-04", "RACE", 0, 0);
        noRace.setCancelled(true);
        raceScoreRepository.save(noRace);
        mockMvc.perform(get("/scores/me/last-round").header("X-User-Id", userId1))
            .andExpect(jsonPath("$.raceId").value("2026-04"))
            .andExpect(jsonPath("$.leagues[0].points").value(8));
    }

    // --- helpers ---

    private RaceScore score(UUID userId, UUID leagueId, String raceId, String session, int topN, int bonus) {
        RaceScore s = new RaceScore();
        s.setUserId(userId);
        s.setLeagueId(leagueId);
        s.setRaceId(raceId);
        s.setSessionType(session);
        s.setTopNPoints(topN);
        s.setBonusPoints(bonus);
        s.setTotalPoints(topN + bonus);
        return s;
    }

    private LeagueStanding standing(UUID userId, UUID leagueId, int points, int rank) {
        LeagueStanding ls = new LeagueStanding();
        ls.setUserId(userId);
        ls.setLeagueId(leagueId);
        ls.setTotalPoints(points);
        ls.setRank(rank);
        return ls;
    }
}
