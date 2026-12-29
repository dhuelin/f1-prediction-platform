package dev.huelin.pitwallguru.scoring.service;

import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.scoring.dto.OffsetTier;
import dev.huelin.pitwallguru.scoring.dto.PredictionData;
import dev.huelin.pitwallguru.scoring.dto.RoundReport.BestPick;
import dev.huelin.pitwallguru.scoring.dto.RoundReport.LeagueRound;
import dev.huelin.pitwallguru.scoring.dto.ScoringConfigData;
import dev.huelin.pitwallguru.scoring.internal.LeagueLookup;
import dev.huelin.pitwallguru.scoring.internal.PredictionLookup;
import dev.huelin.pitwallguru.scoring.model.RaceScore;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class RoundReportServiceTest {

    private static final String RACE = "2026-05";

    private final UUID me = UUID.randomUUID();
    private final UUID ben = UUID.randomUUID();
    private final UUID cat = UUID.randomUUID();
    private final UUID league = UUID.randomUUID();

    private final RaceScoreRepository scores = mock(RaceScoreRepository.class);
    private final LeagueLookup leagues = mock(LeagueLookup.class);
    private final PredictionLookup predictions = mock(PredictionLookup.class);
    private final F1DataClient f1 = mock(F1DataClient.class);
    private final RoundReportService service =
        new RoundReportService(scores, leagues, predictions, f1, new ProximityScoreEngine());

    @BeforeEach
    void setUp() {
        when(leagues.leaguesOf(Set.of(me))).thenReturn(Set.of(league));
        when(leagues.getConfigForRace(any(), eq(RACE), anyInt())).thenReturn(new ScoringConfigData(
            3, 10, List.of(new OffsetTier(1, 7)), 1, new BigDecimal("2.0"), true, true, true, true, true, null));
        when(scores.findLastFinishedRaceId(Set.of(league))).thenReturn(RACE);
    }

    @Test
    void nothingScored_isEmpty() {
        when(scores.findLastFinishedRaceId(Set.of(league))).thenReturn(null);
        assertThat(service.lastRound(me)).isEmpty();
    }

    @Test
    void sprintAndRaceAreSummed_andTiesShareTheRank() {
        given(score(me, "RACE", 10), score(me, "SPRINT", 5), score(ben, "RACE", 15), score(cat, "RACE", 20));
        assertThat(service.lastRound(me).orElseThrow().leagues())
            .containsExactly(new LeagueRound(league, 15, 2, true, 3, 17, 20));
    }

    @Test
    void withoutAPrediction_showsTheLeagueOnly() {
        given(score(ben, "RACE", 15), score(cat, "RACE", 20));
        var report = service.lastRound(me).orElseThrow();
        assertThat(report.leagues()).containsExactly(new LeagueRound(league, null, null, false, 2, 18, 20));
        assertThat(report.bestPick()).isNull();
    }

    @Test
    void allNegative_keepsTheRealBest() {
        given(score(me, "RACE", -5), score(ben, "RACE", -2));
        assertThat(service.lastRound(me).orElseThrow().leagues())
            .containsExactly(new LeagueRound(league, -5, 2, false, 2, -3, -2));
    }

    @Test
    void bestPick_isTheOneThatEarnedMost() {
        given(score(me, "RACE", 17), score(me, "SPRINT", 7));
        picks("RACE", "NOR", "VER", "PIA");
        picks("SPRINT", "VER", "NOR", "PIA");
        when(f1.classifiedDrivers(RACE, "RACE")).thenReturn(List.of("VER", "HAM", "PIA", "NOR"));
        when(f1.classifiedDrivers(RACE, "SPRINT")).thenReturn(List.of("NOR", "VER"));
        assertThat(service.lastRound(me).orElseThrow().bestPick()).isEqualTo(new BestPick("RACE", "PIA", 3, 3));
    }

    @Test
    void bestPick_belowTheLeaguesDepthDoesNotCount() {
        given(score(me, "RACE", 0));
        picks("RACE", "NOR", "VER", "PIA", "HAM");
        when(f1.classifiedDrivers(RACE, "RACE")).thenReturn(List.of("RUS", "LEC", "SAI", "HAM"));
        assertThat(service.lastRound(me).orElseThrow().bestPick()).isNull();
    }

    @Test
    void bestPick_countsInTheDeepestLeagueThatScoredIt() {
        UUID deep = UUID.randomUUID();
        when(leagues.leaguesOf(Set.of(me))).thenReturn(Set.of(league, deep));
        when(leagues.getConfigForRace(eq(deep), eq(RACE), anyInt())).thenReturn(new ScoringConfigData(
            10, 10, List.of(new OffsetTier(1, 7)), 1, new BigDecimal("2.0"), true, true, true, true, true, null));
        when(scores.findLastFinishedRaceId(Set.of(league, deep))).thenReturn(RACE);
        RaceScore inDeep = score(me, "RACE", 10);
        inDeep.setLeagueId(deep);
        when(scores.findByLeagueIdInAndRaceIdAndCancelledFalse(Set.of(league, deep), RACE))
            .thenReturn(List.of(score(me, "RACE", 0), inDeep));
        picks("RACE", "NOR", "VER", "PIA", "HAM");
        when(f1.classifiedDrivers(RACE, "RACE")).thenReturn(List.of("RUS", "LEC", "SAI", "HAM"));
        var report = service.lastRound(me).orElseThrow();
        assertThat(report.leagues()).hasSize(2);
        assertThat(report.bestPick()).isEqualTo(new BestPick("RACE", "HAM", 4, 4));
    }

    @Test
    void unreadableResult_leavesTheBestPickOut() {
        given(score(me, "RACE", 17));
        picks("RACE", "NOR", "VER", "PIA");
        when(f1.classifiedDrivers(RACE, "RACE")).thenReturn(List.of());
        assertThat(service.lastRound(me).orElseThrow().bestPick()).isNull();
    }

    private void given(RaceScore... rows) {
        when(scores.findByLeagueIdInAndRaceIdAndCancelledFalse(Set.of(league), RACE)).thenReturn(List.of(rows));
    }

    private void picks(String session, String... codes) {
        when(predictions.findPrediction(me, RACE, session))
            .thenReturn(Optional.of(new PredictionData(me, session, List.of(codes), List.of(), null)));
    }

    private RaceScore score(UUID user, String session, int points) {
        RaceScore s = new RaceScore();
        s.setUserId(user);
        s.setLeagueId(league);
        s.setRaceId(RACE);
        s.setSessionType(session);
        s.setTotalPoints(points);
        return s;
    }
}
