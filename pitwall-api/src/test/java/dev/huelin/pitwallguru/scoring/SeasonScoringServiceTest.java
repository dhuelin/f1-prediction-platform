package dev.huelin.pitwallguru.scoring;

import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.prediction.api.SeasonPicksDirectory;
import dev.huelin.pitwallguru.prediction.api.SeasonPicksDirectory.SeasonPicks;
import dev.huelin.pitwallguru.scoring.dto.LeagueMemberData;
import dev.huelin.pitwallguru.scoring.dto.OffsetTier;
import dev.huelin.pitwallguru.scoring.dto.ScoringConfigData;
import dev.huelin.pitwallguru.scoring.internal.LeagueLookup;
import dev.huelin.pitwallguru.scoring.model.SeasonScore;
import dev.huelin.pitwallguru.scoring.repository.SeasonScoreRepository;
import dev.huelin.pitwallguru.scoring.service.SeasonScoringService;
import dev.huelin.pitwallguru.scoring.service.StandingsService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.*;

class SeasonScoringServiceTest {

    private static final Instant NOW = Instant.parse("2027-12-05T16:00:00Z");
    private static final Instant LOCK = Instant.parse("2027-03-13T15:00:00Z");
    private static final UUID LEAGUE = UUID.randomUUID();
    private static final UUID ME = UUID.randomUUID();
    private static final UUID FRIEND = UUID.randomUUID();
    private static final F1DataClient.SeasonFinal FINAL = new F1DataClient.SeasonFinal("2027-24", 24,
        List.of("NOR", "VER", "LEC", "PIA"), List.of("McLaren", "Ferrari", "Red Bull", "Mercedes"));

    private final F1DataClient f1 = mock(F1DataClient.class);
    private final SeasonPicksDirectory picks = mock(SeasonPicksDirectory.class);
    private final LeagueLookup leagues = mock(LeagueLookup.class);
    private final SeasonScoreRepository scores = mock(SeasonScoreRepository.class);
    private final StandingsService standings = mock(StandingsService.class);
    private final SeasonScoringService service = new SeasonScoringService(
        f1, picks, leagues, scores, standings, Clock.fixed(NOW, ZoneOffset.UTC),
        mock(org.springframework.transaction.PlatformTransactionManager.class));

    @BeforeEach
    void setUp() {
        when(picks.lockTime(2027)).thenReturn(LOCK);
        when(leagues.leaguesOf(anyCollection())).thenReturn(Set.of(LEAGUE));
        when(leagues.getMembers(LEAGUE)).thenReturn(List.of(
            new LeagueMemberData(ME, 0, null), new LeagueMemberData(FRIEND, 0, null)));
        when(leagues.getConfig(LEAGUE, 2027, 24)).thenReturn(config(true, 20));
        when(scores.findByLeagueIdAndSeason(LEAGUE, 2027)).thenReturn(new ArrayList<>());
    }

    private static ScoringConfigData config(boolean on, int points) {
        return new ScoringConfigData(10, 10, List.of(new OffsetTier(1, 7)), 1, new BigDecimal("2.0"),
            true, true, true, true, true, null, on, points);
    }

    @SuppressWarnings("unchecked")
    private List<SeasonScore> saved() {
        ArgumentCaptor<Iterable<SeasonScore>> captor = ArgumentCaptor.forClass(Iterable.class);
        verify(scores).saveAll(captor.capture());
        List<SeasonScore> out = new ArrayList<>();
        captor.getValue().forEach(out::add);
        return out;
    }

    @SuppressWarnings("unchecked")
    private List<SeasonScore> deleted() {
        ArgumentCaptor<Iterable<SeasonScore>> captor = ArgumentCaptor.forClass(Iterable.class);
        verify(scores).deleteAll(captor.capture());
        List<SeasonScore> out = new ArrayList<>();
        captor.getValue().forEach(out::add);
        return out;
    }

    @Test
    void nothingBeforeTheLastRace() {
        when(f1.seasonFinal(2027)).thenReturn(Optional.empty());
        service.scoreSeasonIfOver(2027);
        verifyNoInteractions(scores, standings);
    }

    @Test
    void scoresEveryMemberWithPicksAndUpdatesStandings() {
        when(f1.seasonFinal(2027)).thenReturn(Optional.of(FINAL));
        when(picks.getSeasonPicks(2027)).thenReturn(List.of(
            new SeasonPicks(ME, List.of("NOR", "LEC", "HAM"), List.of("McLaren", "Ferrari", "Red Bull"), LOCK.minusSeconds(60))));

        service.scoreSeasonIfOver(2027);

        List<SeasonScore> s = saved();
        assertThat(s).hasSize(1);
        assertThat(s.get(0).getUserId()).isEqualTo(ME);
        assertThat(s.get(0).getDriverPoints()).isEqualTo(20 + 10);      // NOR exact, LEC top 3 elsewhere
        assertThat(s.get(0).getConstructorPoints()).isEqualTo(60);
        assertThat(s.get(0).getTotalPoints()).isEqualTo(90);
        verify(standings).recalculate(LEAGUE, "2027-24", SessionCompleteEvent.SessionType.RACE);
    }

    @Test
    void picksChangedAfterTheLockDoNotCount() {
        when(f1.seasonFinal(2027)).thenReturn(Optional.of(FINAL));
        when(picks.getSeasonPicks(2027)).thenReturn(List.of(
            new SeasonPicks(ME, List.of("NOR", "VER", "LEC"), List.of("McLaren", "Ferrari", "Red Bull"), LOCK.plusSeconds(1))));
        when(leagues.leaguesOf(anyCollection())).thenReturn(Set.of());
        when(scores.findDistinctLeagueIdsBySeason(2027)).thenReturn(List.of(LEAGUE));

        service.scoreSeasonIfOver(2027);

        assertThat(saved()).isEmpty();
    }

    @Test
    void switchedOffRemovesEarlierSeasonPoints() {
        SeasonScore old = new SeasonScore();
        old.setUserId(ME);
        old.setLeagueId(LEAGUE);
        old.setSeason(2027);
        old.setTotalPoints(60);
        when(scores.findByLeagueIdAndSeason(LEAGUE, 2027)).thenReturn(new ArrayList<>(List.of(old)));
        when(leagues.getConfig(LEAGUE, 2027, 24)).thenReturn(config(false, 20));
        when(f1.seasonFinal(2027)).thenReturn(Optional.of(FINAL));
        when(picks.getSeasonPicks(2027)).thenReturn(List.of(
            new SeasonPicks(ME, List.of("NOR", "VER", "LEC"), List.of("McLaren", "Ferrari", "Red Bull"), LOCK.minusSeconds(1))));

        service.scoreSeasonIfOver(2027);

        assertThat(deleted()).containsExactly(old);
        assertThat(saved()).isEmpty();
    }

    @Test
    void reScoringUpdatesTheSameRow() {
        SeasonScore old = new SeasonScore();
        old.setUserId(ME);
        old.setLeagueId(LEAGUE);
        old.setSeason(2027);
        old.setTotalPoints(10);
        when(scores.findByLeagueIdAndSeason(LEAGUE, 2027)).thenReturn(new ArrayList<>(List.of(old)));
        when(f1.seasonFinal(2027)).thenReturn(Optional.of(FINAL));
        when(picks.getSeasonPicks(2027)).thenReturn(List.of(
            new SeasonPicks(ME, List.of("NOR", "VER", "LEC"), List.of("McLaren", "Ferrari", "Red Bull"), null)));

        service.scoreSeasonIfOver(2027);

        assertThat(saved()).containsExactly(old);
        assertThat(old.getTotalPoints()).isEqualTo(120);
        assertThat(deleted()).isEmpty();
    }
}
