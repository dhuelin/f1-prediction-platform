package dev.huelin.pitwallguru.scoring.service;

import dev.huelin.pitwallguru.auth.api.UserDeletedEvent;
import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.league.api.LeagueMemberRemovedEvent;
import dev.huelin.pitwallguru.prediction.api.SeasonPicksDirectory;
import dev.huelin.pitwallguru.prediction.api.SeasonPicksDirectory.SeasonPicks;
import dev.huelin.pitwallguru.scoring.dto.LeagueMemberData;
import dev.huelin.pitwallguru.scoring.dto.ScoringConfigData;
import dev.huelin.pitwallguru.scoring.internal.LeagueLookup;
import dev.huelin.pitwallguru.scoring.model.SeasonScore;
import dev.huelin.pitwallguru.scoring.repository.SeasonScoreRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Scores season picks (#216) once the season's last race has a result, and again
 * on every later result or amendment of that season, and daily, so a changed
 * result, the official standings, a league's switch or a rejoined member are
 * picked up. Each run replaces the season's scores in every league it touches.
 * Runs one at a time (the app is a single instance), each league in its own
 * transaction.
 */
@Service
public class SeasonScoringService {

    private static final Logger log = LoggerFactory.getLogger(SeasonScoringService.class);

    private final F1DataClient f1Data;
    private final SeasonPicksDirectory seasonPicks;
    private final LeagueLookup leagueLookup;
    private final SeasonScoreRepository seasonScores;
    private final StandingsService standingsService;
    private final Clock clock;
    private final TransactionTemplate tx;

    public SeasonScoringService(F1DataClient f1Data, SeasonPicksDirectory seasonPicks, LeagueLookup leagueLookup,
                                SeasonScoreRepository seasonScores, StandingsService standingsService, Clock clock,
                                org.springframework.transaction.PlatformTransactionManager transactionManager) {
        this.tx = new TransactionTemplate(transactionManager);
        this.f1Data = f1Data;
        this.seasonPicks = seasonPicks;
        this.leagueLookup = leagueLookup;
        this.seasonScores = seasonScores;
        this.standingsService = standingsService;
        this.clock = clock;
    }

    /** Scores the season if it is over; does nothing before its last race has a result. */
    public synchronized void scoreSeasonIfOver(int season) {
        Optional<F1DataClient.SeasonFinal> fin = f1Data.seasonFinal(season);
        if (fin.isEmpty()) return;
        F1DataClient.SeasonFinal result = fin.get();

        // Like race picks: a change after the lock never counted.
        Instant lock = seasonPicks.lockTime(season);
        Map<UUID, SeasonPicks> picks = seasonPicks.getSeasonPicks(season).stream()
            .filter(p -> lock == null || p.updatedAt() == null || !p.updatedAt().isAfter(lock))
            .collect(Collectors.toMap(SeasonPicks::userId, Function.identity(), (a, b) -> a));

        Set<UUID> leagueIds = new LinkedHashSet<>(seasonScores.findDistinctLeagueIdsBySeason(season));
        leagueIds.addAll(leagueLookup.leaguesOf(picks.keySet()));
        for (UUID leagueId : leagueIds) {
            tx.executeWithoutResult(status -> scoreLeague(leagueId, season, result, picks));
        }
        log.info("Scored {} season picks in {} leagues for {}", picks.size(), leagueIds.size(), season);
    }

    private void scoreLeague(UUID leagueId, int season, F1DataClient.SeasonFinal result, Map<UUID, SeasonPicks> picks) {
        ScoringConfigData config = leagueLookup.getConfig(leagueId, season, result.lastRound());
        Map<UUID, SeasonScore> existing = seasonScores.findByLeagueIdAndSeason(leagueId, season).stream()
            .collect(Collectors.toMap(SeasonScore::getUserId, Function.identity(), (a, b) -> a));

        List<SeasonScore> keep = new ArrayList<>();
        if (config.seasonPicksEnabled()) {
            for (LeagueMemberData m : leagueLookup.getMembers(leagueId)) {
                SeasonPicks p = picks.get(m.userId());
                if (p == null) continue;
                int drivers = SeasonPicksScoring.score(p.drivers(), result.drivers(), config.seasonPickPoints());
                int constructors = SeasonPicksScoring.score(p.constructors(), result.constructors(), config.seasonPickPoints());
                SeasonScore s = existing.remove(m.userId());
                if (s == null) s = new SeasonScore();
                s.setUserId(m.userId());
                s.setLeagueId(leagueId);
                s.setSeason(season);
                s.setDriverPoints(drivers);
                s.setConstructorPoints(constructors);
                s.setTotalPoints(drivers + constructors);
                s.setScoredAt(clock.instant());
                keep.add(s);
            }
        }
        // Switched off, left the league, or picks no longer valid: no season points here.
        seasonScores.deleteAll(existing.values());
        seasonScores.saveAll(keep);
        seasonScores.flush();
        standingsService.recalculate(leagueId, result.lastRaceId(), SessionCompleteEvent.SessionType.RACE);
    }

    /** Daily: this season and last, in case the last race's result came in near New Year. */
    @Scheduled(cron = "0 30 7 * * *")
    public void daily() {
        int year = clock.instant().atZone(java.time.ZoneOffset.UTC).getYear();
        for (int season : new int[] {year - 1, year}) {
            try {
                scoreSeasonIfOver(season);
            } catch (RuntimeException e) {
                log.error("Daily season picks scoring for {} failed", season, e);
            }
        }
    }

    @EventListener
    @Transactional
    public void onUserDeleted(UserDeletedEvent event) {
        seasonScores.deleteAll(seasonScores.findByUserId(event.userId()));
    }

    @EventListener
    @Transactional
    public void onMemberRemoved(LeagueMemberRemovedEvent event) {
        seasonScores.deleteAll(seasonScores.findByUserIdAndLeagueId(event.userId(), event.leagueId()));
    }
}
