package dev.huelin.pitwallguru.scoring;

import dev.huelin.pitwallguru.common.events.RaceResultFinalEvent;
import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.scoring.internal.LeagueLookup;
import dev.huelin.pitwallguru.scoring.internal.PredictionLookup;
import dev.huelin.pitwallguru.scoring.dto.*;
import dev.huelin.pitwallguru.scoring.model.RaceScore;
import dev.huelin.pitwallguru.scoring.repository.LeagueStandingRepository;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import dev.huelin.pitwallguru.scoring.service.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ScoringOrchestratorTest {

    @Mock PredictionLookup predictionClient;
    @Mock F1DataClient f1DataClient;
    @Mock LeagueLookup leagueClient;
    @Mock RaceScoreRepository raceScoreRepository;
    @Mock LeagueStandingRepository standingRepository;
    @Mock StandingsService standingsService;

    ScoringOrchestrator orchestrator;

    private final UUID userId = UUID.randomUUID();
    private final UUID leagueId = UUID.randomUUID();

    private static final ScoringConfigData CONFIG = new ScoringConfigData(
        10, 10,
        List.of(new OffsetTier(1, 7), new OffsetTier(2, 2)),
        1, new BigDecimal("2.0"),
        true, true, true, true, true, null
    );

    @BeforeEach
    void setUp() {
        orchestrator = new ScoringOrchestrator(
            predictionClient, f1DataClient, leagueClient,
            new ProximityScoreEngine(), new BonusBetScoreEngine(),
            standingsService, raceScoreRepository, standingRepository, java.time.Clock.systemUTC()
        );

        // Default: no deadline (fail open), one league, one member, standard config, no existing score
        when(f1DataClient.scoringTerms(anyString(), anyString()))
            .thenReturn(new dev.huelin.pitwallguru.integration.f1data.F1DataClient.ScoringTerms(null, dev.huelin.pitwallguru.f1data.model.Session.Ruling.NORMAL, null, false));
        when(standingRepository.findDistinctLeagueIds()).thenReturn(List.of(leagueId));
        when(raceScoreRepository.findDistinctLeagueIdsByRaceId(anyString())).thenReturn(List.of());
        when(leagueClient.getMembers(leagueId)).thenReturn(List.of(new LeagueMemberData(userId, 0, null)));
        when(leagueClient.getConfigForRace(eq(leagueId), anyString(), anyInt())).thenReturn(CONFIG);
        when(raceScoreRepository.findByUserIdAndLeagueIdAndRaceIdAndSessionType(
                any(), any(), any(), any())).thenReturn(Optional.empty());
        when(raceScoreRepository.saveAll(anyList())).thenAnswer(inv -> inv.getArgument(0));
        // Enough points in the league to cover every stake in these tests.
        lenient().when(raceScoreRepository.sumPointsByUserIdAndLeagueId(any(), any())).thenReturn(1000);
    }

    @Test
    void sprint_notScored_whenTheLeagueTurnedSprintScoringOff() {
        ScoringConfigData noSprints = new ScoringConfigData(
            10, 10, List.of(new OffsetTier(1, 7), new OffsetTier(2, 2)), 1, new BigDecimal("2.0"),
            true, true, true, true, false, null);
        when(leagueClient.getConfigForRace(eq(leagueId), anyString(), anyInt())).thenReturn(noSprints);
        when(predictionClient.getPredictions("2026-05", "SPRINT")).thenReturn(List.of(
            new PredictionData(userId, "SPRINT", List.of("VER"), List.of(), null)));

        orchestrator.scoreRace("2026-05", SessionCompleteEvent.SessionType.SPRINT,
            List.of(new RaceResultFinalEvent.DriverResult("VER", 1, RaceResultFinalEvent.DriverStatus.CLASSIFIED)),
            null, 0, false, false, 5);

        verify(raceScoreRepository, never()).saveAll(anyList());
    }

    @Test
    void catchUpPoints_countTowardsTheStakeBudget() {
        // A late joiner with no race points yet but 40 catch-up points can stake 40.
        when(leagueClient.getMembers(leagueId)).thenReturn(List.of(new LeagueMemberData(userId, 40, null)));
        when(raceScoreRepository.sumPointsByUserIdAndLeagueId(any(), any())).thenReturn(0);
        when(predictionClient.getPredictions("2026-09", "RACE")).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of("VER"),
                List.of(new BetData("FASTEST_LAP", 100, "VER")), null)));

        orchestrator.scoreRace("2026-09", SessionCompleteEvent.SessionType.RACE,
            List.of(new RaceResultFinalEvent.DriverResult("VER", 1, RaceResultFinalEvent.DriverStatus.CLASSIFIED)),
            "VER", 0, false, false, 9);

        ArgumentCaptor<List<RaceScore>> captor = ArgumentCaptor.forClass(List.class);
        verify(raceScoreRepository).saveAll(captor.capture());
        RaceScore saved = captor.getValue().get(0);
        assertThat(saved.getStakeBudget()).isEqualTo(40);
        assertThat(saved.getBonusPoints()).isPositive();
    }

    @Test
    void memberDeletedWhileScoring_getsNoScoreWritten() {
        // #204: the account is deleted (and its scores cleaned up) after the
        // member list was read but before the scores are saved.
        UUID deleted = UUID.randomUUID();
        when(leagueClient.getMembers(leagueId)).thenReturn(
            List.of(new LeagueMemberData(userId, 0, null), new LeagueMemberData(deleted, 0, null)),
            List.of(new LeagueMemberData(userId, 0, null)));
        when(predictionClient.getPredictions("2026-10", "RACE")).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of("VER"), List.of(), null),
            new PredictionData(deleted, "RACE", List.of("VER"), List.of(), null)));

        orchestrator.scoreRace("2026-10", SessionCompleteEvent.SessionType.RACE,
            List.of(new RaceResultFinalEvent.DriverResult("VER", 1, RaceResultFinalEvent.DriverStatus.CLASSIFIED)),
            null, 0, false, false, 10);

        ArgumentCaptor<List<RaceScore>> captor = ArgumentCaptor.forClass(List.class);
        verify(raceScoreRepository).saveAll(captor.capture());
        assertThat(captor.getValue()).extracting(RaceScore::getUserId).containsExactly(userId);
    }

    @Test
    void whoJoinedAfterARaceWasScored_isLeftOutWhenItsResultIsCorrected() {
        // #412: their catch-up points already include this race.
        Instant over = Instant.parse("2026-05-03T15:00:00Z");
        UUID late = UUID.randomUUID();
        when(leagueClient.getMembers(leagueId)).thenReturn(List.of(
            new LeagueMemberData(userId, 0, over.minusSeconds(60)), new LeagueMemberData(late, 12, over.plusSeconds(60))));
        when(predictionClient.getPredictions("2026-07", "RACE")).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of("VER"), List.of(), null),
            new PredictionData(late, "RACE", List.of("VER"), List.of(), null)));

        scoredAgain(over, true);
        assertThat(savedUsers()).containsExactly(userId);

        // A run that failed for some leagues isn't marked as scored; this league's own scores tell.
        when(raceScoreRepository.findByLeagueIdAndRaceIdAndSessionType(leagueId, "2026-07", "RACE"))
            .thenReturn(List.of(new RaceScore()));
        scoredAgain(over, false);
        assertThat(savedUsers()).containsExactly(userId);
    }

    @Test
    void whoJoinedBetweenTheResultAndItsFirstScoring_isScored() {
        Instant over = Instant.parse("2026-05-03T15:00:00Z");
        when(leagueClient.getMembers(leagueId)).thenReturn(List.of(new LeagueMemberData(userId, 0, over.plusSeconds(60))));
        when(predictionClient.getPredictions("2026-07", "RACE")).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of("VER"), List.of(), null)));

        scoredAgain(over, false);
        assertThat(savedUsers()).containsExactly(userId);

        // And stays scored when the result is corrected.
        when(raceScoreRepository.findByUserIdAndLeagueIdAndRaceIdAndSessionType(userId, leagueId, "2026-07", "RACE"))
            .thenReturn(Optional.of(new RaceScore()));
        scoredAgain(over, true);
        assertThat(savedUsers()).containsExactly(userId);
    }

    @Test
    void whoJoinedWhileTheRaceWasCancelled_isScoredOnceItCountsAgain() {
        Instant over = Instant.parse("2026-05-03T15:00:00Z");
        Instant cancelled = over.plusSeconds(3600);
        UUID beforeCancelling = UUID.randomUUID();
        when(leagueClient.getMembers(leagueId)).thenReturn(List.of(
            new LeagueMemberData(userId, 0, cancelled.plusSeconds(60)),
            new LeagueMemberData(beforeCancelling, 12, over.plusSeconds(60))));
        when(predictionClient.getPredictions("2026-07", "RACE")).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of("VER"), List.of(), null),
            new PredictionData(beforeCancelling, "RACE", List.of("VER"), List.of(), null)));
        RaceScore zero = new RaceScore();
        zero.setCancelled(true);
        zero.setScoredAt(cancelled);
        when(raceScoreRepository.findByLeagueIdAndRaceIdAndSessionType(leagueId, "2026-07", "RACE")).thenReturn(List.of(zero));

        scoredAgain(over, true);
        assertThat(savedUsers()).containsExactly(userId);
    }

    private void scoredAgain(Instant completedAt, boolean scoredBefore) {
        when(f1DataClient.scoringTerms("2026-07", "RACE")).thenReturn(new dev.huelin.pitwallguru.integration.f1data.F1DataClient.ScoringTerms(
            null, dev.huelin.pitwallguru.f1data.model.Session.Ruling.NORMAL, completedAt, scoredBefore));
        orchestrator.scoreRace("2026-07", SessionCompleteEvent.SessionType.RACE,
            List.of(new RaceResultFinalEvent.DriverResult("VER", 1, RaceResultFinalEvent.DriverStatus.CLASSIFIED)),
            null, 0, false, false, 7);
    }

    private List<UUID> savedUsers() {
        ArgumentCaptor<List<RaceScore>> captor = ArgumentCaptor.forClass(List.class);
        verify(raceScoreRepository, org.mockito.Mockito.atLeastOnce()).saveAll(captor.capture());
        return captor.getValue().stream().map(RaceScore::getUserId).toList();
    }

    @Test
    void partialDistance_halvesAllPoints() {
        // VER predicted 1st, actually 1st → 10 topN pts; no bets
        when(predictionClient.getPredictions("2026-01", "RACE")).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of("VER"), List.of(), null)
        ));

        orchestrator.scoreRace("2026-01", SessionCompleteEvent.SessionType.RACE,
            List.of(new RaceResultFinalEvent.DriverResult("VER", 1, RaceResultFinalEvent.DriverStatus.CLASSIFIED)),
            null, 0, true, false, 1);

        ArgumentCaptor<List<RaceScore>> captor = ArgumentCaptor.forClass(List.class);
        verify(raceScoreRepository).saveAll(captor.capture());
        RaceScore saved = captor.getValue().get(0);

        assertThat(saved.getTopNPoints()).isEqualTo(5);   // 10 / 2
        assertThat(saved.getBonusPoints()).isEqualTo(0);
        assertThat(saved.getTotalPoints()).isEqualTo(5);
        assertThat(saved.isPartialDistance()).isTrue();
    }

    @Test
    void ownersHalfPointsRuling_halves_evenWhenTheEventSaysFullDistance() {
        when(f1DataClient.scoringTerms("2026-14", "RACE")).thenReturn(new dev.huelin.pitwallguru.integration.f1data.F1DataClient.ScoringTerms(null, dev.huelin.pitwallguru.f1data.model.Session.Ruling.HALF_POINTS, null, false));
        when(predictionClient.getPredictions("2026-14", "RACE")).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of("VER"), List.of(), null)));

        orchestrator.scoreRace("2026-14", SessionCompleteEvent.SessionType.RACE,
            List.of(new RaceResultFinalEvent.DriverResult("VER", 1, RaceResultFinalEvent.DriverStatus.CLASSIFIED)),
            null, 0, false, false, 14);

        ArgumentCaptor<List<RaceScore>> captor = ArgumentCaptor.forClass(List.class);
        verify(raceScoreRepository).saveAll(captor.capture());
        assertThat(captor.getValue().get(0).getTotalPoints()).isEqualTo(5);
        assertThat(captor.getValue().get(0).isPartialDistance()).isTrue();
    }

    @Test
    void ownersCancelledRuling_scoresZero_andMarksTheScoreCancelled() {
        when(f1DataClient.scoringTerms("2026-06", "RACE")).thenReturn(new dev.huelin.pitwallguru.integration.f1data.F1DataClient.ScoringTerms(null, dev.huelin.pitwallguru.f1data.model.Session.Ruling.CANCELLED, null, false));
        when(predictionClient.getPredictions("2026-06", "RACE")).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of("VER"), List.of(), null)));

        orchestrator.scoreRace("2026-06", SessionCompleteEvent.SessionType.RACE, List.of(), null, 0, false, false, 6);

        ArgumentCaptor<List<RaceScore>> captor = ArgumentCaptor.forClass(List.class);
        verify(raceScoreRepository).saveAll(captor.capture());
        assertThat(captor.getValue().get(0).getTotalPoints()).isZero();
        assertThat(captor.getValue().get(0).isCancelled()).isTrue();
    }

    @Test
    void partialDistance_halvesNegativeBonusFloorTowardZero() {
        // Losing FASTEST_LAP bet: stake=50, loss=-50; halved = -25
        when(predictionClient.getPredictions("2026-01", "RACE")).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of("VER"),
                List.of(new BetData("FASTEST_LAP", 50, "HAM")), null)  // HAM wrong, VER is fastest
        ));

        orchestrator.scoreRace("2026-01", SessionCompleteEvent.SessionType.RACE,
            List.of(new RaceResultFinalEvent.DriverResult("VER", 1, RaceResultFinalEvent.DriverStatus.CLASSIFIED)),
            "VER", 0, true, false, 1);

        ArgumentCaptor<List<RaceScore>> captor = ArgumentCaptor.forClass(List.class);
        verify(raceScoreRepository).saveAll(captor.capture());
        RaceScore saved = captor.getValue().get(0);

        assertThat(saved.getTopNPoints()).isEqualTo(5);    // 10 / 2
        assertThat(saved.getBonusPoints()).isEqualTo(-25); // -50 / 2
        assertThat(saved.getTotalPoints()).isEqualTo(-20);
    }

    @Test
    void cancelledRace_storesZeroPointsForAllUsers() {
        when(predictionClient.getPredictions("2026-02", "RACE")).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of("VER"), List.of(), null)
        ));

        orchestrator.scoreRace("2026-02", SessionCompleteEvent.SessionType.RACE,
            List.of(), null, 0, false, true, 1);

        ArgumentCaptor<List<RaceScore>> captor = ArgumentCaptor.forClass(List.class);
        verify(raceScoreRepository).saveAll(captor.capture());
        RaceScore saved = captor.getValue().get(0);

        assertThat(saved.getTopNPoints()).isEqualTo(0);
        assertThat(saved.getBonusPoints()).isEqualTo(0);
        assertThat(saved.getTotalPoints()).isEqualTo(0);
        assertThat(saved.isCancelled()).isTrue();
    }

    @Test
    void firstScoring_fixesStakeBudgetFromPointsBeforeThisRace() {
        when(raceScoreRepository.sumPointsByUserIdAndLeagueId(userId, leagueId)).thenReturn(30);
        when(predictionClient.getPredictions("2026-07", "RACE")).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of(),
                List.of(new BetData("FASTEST_LAP", 50, "VER")), null)
        ));

        orchestrator.scoreRace("2026-07", SessionCompleteEvent.SessionType.RACE,
            List.of(new RaceResultFinalEvent.DriverResult("VER", 1, RaceResultFinalEvent.DriverStatus.CLASSIFIED)),
            "VER", 0, false, false, 1);

        ArgumentCaptor<List<RaceScore>> captor = ArgumentCaptor.forClass(List.class);
        verify(raceScoreRepository).saveAll(captor.capture());
        RaceScore saved = captor.getValue().get(0);
        assertThat(saved.getStakeBudget()).isEqualTo(30);
        assertThat(saved.getBonusPoints()).isEqualTo(60); // stake capped at 30, * 2.0
    }

    @Test
    void rescoring_reusesStakeBudget_evenIfLaterRacesAddedPoints() {
        RaceScore existing = new RaceScore();
        existing.setUserId(userId);
        existing.setLeagueId(leagueId);
        existing.setTotalPoints(5);
        existing.setStakeBudget(20);
        when(raceScoreRepository.findByUserIdAndLeagueIdAndRaceIdAndSessionType(
                userId, leagueId, "2026-08", "RACE")).thenReturn(Optional.of(existing));
        // Later races have since been scored, so the league sum is much higher.
        when(raceScoreRepository.sumPointsByUserIdAndLeagueId(userId, leagueId)).thenReturn(500);
        when(predictionClient.getPredictions("2026-08", "RACE")).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of(),
                List.of(new BetData("FASTEST_LAP", 50, "VER")), null)
        ));

        orchestrator.scoreRace("2026-08", SessionCompleteEvent.SessionType.RACE,
            List.of(new RaceResultFinalEvent.DriverResult("VER", 1, RaceResultFinalEvent.DriverStatus.CLASSIFIED)),
            "VER", 0, false, false, 1);

        ArgumentCaptor<List<RaceScore>> captor = ArgumentCaptor.forClass(List.class);
        verify(raceScoreRepository).saveAll(captor.capture());
        RaceScore saved = captor.getValue().get(0);
        assertThat(saved.getStakeBudget()).isEqualTo(20);
        assertThat(saved.getBonusPoints()).isEqualTo(40); // stake capped at the stored 20
    }

    @Test
    void fastestLapBet_correctDriver_wins() {
        when(predictionClient.getPredictions("2026-03", "RACE")).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of(),
                List.of(new BetData("FASTEST_LAP", 50, "VER")), null)
        ));

        orchestrator.scoreRace("2026-03", SessionCompleteEvent.SessionType.RACE,
            List.of(new RaceResultFinalEvent.DriverResult("VER", 1, RaceResultFinalEvent.DriverStatus.CLASSIFIED)),
            "VER", 0, false, false, 1);

        ArgumentCaptor<List<RaceScore>> captor = ArgumentCaptor.forClass(List.class);
        verify(raceScoreRepository).saveAll(captor.capture());
        RaceScore saved = captor.getValue().get(0);

        assertThat(saved.getBonusPoints()).isEqualTo(100); // 50 * 2.0
    }

    @Test
    void safetyCar_correctCount_wins() {
        when(predictionClient.getPredictions("2026-04", "RACE")).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of(),
                List.of(new BetData("SC_COUNT", 25, "2")), null)
        ));

        orchestrator.scoreRace("2026-04", SessionCompleteEvent.SessionType.RACE,
            List.of(), null, 2, false, false, 1);

        ArgumentCaptor<List<RaceScore>> captor = ArgumentCaptor.forClass(List.class);
        verify(raceScoreRepository).saveAll(captor.capture());
        RaceScore saved = captor.getValue().get(0);

        assertThat(saved.getBonusPoints()).isEqualTo(50); // 25 * 2.0
    }

    @Test
    void noDistinctLeagues_skipsScoring() {
        when(standingRepository.findDistinctLeagueIds()).thenReturn(List.of());
        when(raceScoreRepository.findDistinctLeagueIdsByRaceId(anyString())).thenReturn(List.of());
        // predictions are fetched before league discovery is checked, but scoreLeague is never called
        when(predictionClient.getPredictions(anyString(), anyString())).thenReturn(
            List.of(new PredictionData(userId, "RACE", List.of("VER"), List.of(), null))
        );

        orchestrator.scoreRace("2026-05", SessionCompleteEvent.SessionType.RACE,
            List.of(), null, 0, false, false, 1);

        verify(leagueClient, never()).getMembers(any());
        verify(raceScoreRepository, never()).saveAll(anyList());
    }

    @Test
    void latePrediction_isDropped_zeroScoreNotStored() {
        Instant deadline = Instant.now().minusSeconds(300);
        when(f1DataClient.scoringTerms("2026-06", "RACE")).thenReturn(new dev.huelin.pitwallguru.integration.f1data.F1DataClient.ScoringTerms(deadline, dev.huelin.pitwallguru.f1data.model.Session.Ruling.NORMAL, null, false));

        UUID onTimeUser = UUID.randomUUID();
        UUID lateUser = UUID.randomUUID();
        when(leagueClient.getMembers(leagueId)).thenReturn(List.of(
            new LeagueMemberData(onTimeUser, 0, null),
            new LeagueMemberData(lateUser, 0, null)
        ));

        when(predictionClient.getPredictions("2026-06", "RACE")).thenReturn(List.of(
            new PredictionData(onTimeUser, "RACE", List.of("VER"), List.of(),
                deadline.minusSeconds(60)),   // submitted before deadline — valid
            new PredictionData(lateUser, "RACE", List.of("VER"), List.of(),
                deadline.plusSeconds(10))     // submitted after deadline — dropped
        ));

        orchestrator.scoreRace("2026-06", SessionCompleteEvent.SessionType.RACE,
            List.of(new RaceResultFinalEvent.DriverResult("VER", 1, RaceResultFinalEvent.DriverStatus.CLASSIFIED)),
            null, 0, false, false, 1);

        ArgumentCaptor<List<RaceScore>> captor = ArgumentCaptor.forClass(List.class);
        verify(raceScoreRepository).saveAll(captor.capture());
        List<RaceScore> scores = captor.getValue();

        // Only the on-time user should be scored
        assertThat(scores).hasSize(1);
        assertThat(scores.get(0).getUserId()).isEqualTo(onTimeUser);
    }

    @Test
    void oneLeagueFailingLeavesTheOthersScored() {
        UUID broken = UUID.randomUUID();
        when(standingRepository.findDistinctLeagueIds()).thenReturn(List.of(broken, leagueId));
        when(leagueClient.getMembers(broken)).thenThrow(new IllegalStateException("unreadable rules"));
        when(predictionClient.getPredictions(anyString(), anyString())).thenReturn(List.of(
            new PredictionData(userId, "RACE", List.of("VER"), List.of(), null)));

        orchestrator.scoreRace("2026-05", SessionCompleteEvent.SessionType.RACE,
            List.of(new RaceResultFinalEvent.DriverResult("VER", 1, RaceResultFinalEvent.DriverStatus.CLASSIFIED)),
            "VER", 0, false, false, 5);

        verify(standingsService).recalculate(leagueId, "2026-05", SessionCompleteEvent.SessionType.RACE);
    }
}
