package com.f1predict.scoring.service;

import com.f1predict.auth.api.UserDeletedEvent;
import com.f1predict.common.events.SessionCompleteEvent;
import com.f1predict.integration.f1data.F1DataClient;
import com.f1predict.league.api.LeagueMemberRemovedEvent;
import com.f1predict.prediction.api.SeasonPicksDirectory;
import com.f1predict.prediction.api.SeasonPicksDirectory.SeasonPicks;
import com.f1predict.scoring.dto.LeagueMemberData;
import com.f1predict.scoring.dto.ScoringConfigData;
import com.f1predict.scoring.internal.LeagueLookup;
import com.f1predict.scoring.model.SeasonScore;
import com.f1predict.scoring.repository.SeasonScoreRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Scores season picks (#216) once the season's last race has a result, and again
 * on every later result or amendment of that season, so a changed result is
 * reflected. Each run replaces the season's scores in every league it touches.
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

    public SeasonScoringService(F1DataClient f1Data, SeasonPicksDirectory seasonPicks, LeagueLookup leagueLookup,
                                SeasonScoreRepository seasonScores, StandingsService standingsService, Clock clock) {
        this.f1Data = f1Data;
        this.seasonPicks = seasonPicks;
        this.leagueLookup = leagueLookup;
        this.seasonScores = seasonScores;
        this.standingsService = standingsService;
        this.clock = clock;
    }

    /** Scores the season if it is over; does nothing before its last race has a result. */
    public void scoreSeasonIfOver(int season) {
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
            scoreLeague(leagueId, season, result, picks);
        }
        log.info("Scored {} season picks in {} leagues for {}", picks.size(), leagueIds.size(), season);
    }

    @Transactional
    public void scoreLeague(UUID leagueId, int season, F1DataClient.SeasonFinal result, Map<UUID, SeasonPicks> picks) {
        ScoringConfigData config = leagueLookup.getConfig(leagueId, result.lastRound());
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
