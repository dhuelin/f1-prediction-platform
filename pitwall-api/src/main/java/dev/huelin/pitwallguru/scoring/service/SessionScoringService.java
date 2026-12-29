package dev.huelin.pitwallguru.scoring.service;

import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.Optional;
import java.util.Set;

/**
 * Scores a finished race or sprint from its stored results and remembers that it did
 * (#375). The events that start scoring live in memory only, so a restart or a database
 * error can lose one; {@link #catchUp()} finds such sessions and scores them.
 *
 * Scoring always reads the stored results, never those in an event, so a late or
 * repeated run cannot bring back results that were amended since. Runs go one at a time.
 */
@Service
public class SessionScoringService {

    private static final Logger log = LoggerFactory.getLogger(SessionScoringService.class);

    /** Results take up to 8 hours when the safety-car count is missing (ResultIngestionService). */
    static final Duration OVERDUE_AFTER = Duration.ofHours(10);
    private static final Duration OVERDUE_LOOKBACK = Duration.ofDays(14);

    private final F1DataClient f1Data;
    private final ScoringOrchestrator orchestrator;
    private final SeasonScoringService seasonScoring;
    private final Clock clock;
    private final Set<String> reportedOverdue = new HashSet<>();

    public SessionScoringService(F1DataClient f1Data, ScoringOrchestrator orchestrator,
                                 SeasonScoringService seasonScoring, Clock clock) {
        this.f1Data = f1Data;
        this.orchestrator = orchestrator;
        this.seasonScoring = seasonScoring;
        this.clock = clock;
    }

    /**
     * Scores the session if it is over. It stays unscored, and is tried again, if any part fails.
     *
     * @return false when the session isn't over, so there is nothing to tell anyone. When single
     *         leagues failed it is still true: the others have their points.
     */
    public synchronized boolean score(String raceId, SessionCompleteEvent.SessionType type) {
        Optional<F1DataClient.FinishedSession> finished = f1Data.finishedSession(raceId, type.name());
        if (finished.isEmpty()) {
            log.warn("{} {} is not over; nothing to score", raceId, type);
            return false;
        }
        F1DataClient.FinishedSession session = finished.get();
        boolean scored = orchestrator.scoreRace(raceId, type, session.results(), session.fastestLapDriver(),
            session.safetyCars(), false, false, roundOf(raceId));
        scored &= scoreSeason(raceId);
        if (scored) f1Data.markScored(session);
        return true;
    }

    /** At startup and every 5 minutes: scores sessions whose scoring was lost or failed. Sends no pushes. */
    @Scheduled(fixedDelay = 300_000, initialDelay = 45_000)
    public void catchUp() {
        for (F1DataClient.SessionRef s : f1Data.unscoredSessions()) {
            log.warn("{} {} has results that are not scored; scoring it now", s.raceId(), s.sessionType());
            try {
                score(s.raceId(), SessionCompleteEvent.SessionType.valueOf(s.sessionType()));
            } catch (RuntimeException e) {
                log.error("Catching up on {} {} failed; trying again in 5 minutes", s.raceId(), s.sessionType(), e);
            }
        }
        reportOverdue();
    }

    /** One clear error per session and process when points are long overdue, results or not. */
    private void reportOverdue() {
        Instant now = clock.instant();
        for (F1DataClient.SessionRef s : f1Data.sessionsWithoutScores(now.minus(OVERDUE_LOOKBACK),
                now.minus(OVERDUE_AFTER))) {
            if (reportedOverdue.add(s.raceId() + " " + s.sessionType())) {
                log.error("SCORING OVERDUE: {} {} ({}) started more than {} hours ago and is not scored",
                    s.raceId(), s.sessionType(), s.raceName(), OVERDUE_AFTER.toHours());
            }
        }
    }

    /**
     * Season picks (#216) are scored once the season's last race has a result, and
     * again after any later change to that season's results. A failure here never
     * undoes the race scoring; false asks for another run.
     */
    private boolean scoreSeason(String raceId) {
        Integer season = seasonOf(raceId);
        if (season == null) return true;
        try {
            seasonScoring.scoreSeasonIfOver(season);
            return true;
        } catch (RuntimeException e) {
            log.error("Failed to score season picks for {} after {}", season, raceId, e);
            return false;
        }
    }

    /** "2026-05" -> 2026; null when the id has no season prefix. */
    static Integer seasonOf(String raceId) {
        int dash = raceId == null ? -1 : raceId.indexOf('-');
        if (dash <= 0) return null;
        try {
            return Integer.parseInt(raceId.substring(0, dash));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * League scoring configs take effect from a race number; race ids are
     * "<season>-<round>" (e.g. "2026-05"), so the round is the race number.
     */
    static int roundOf(String raceId) {
        int dash = raceId == null ? -1 : raceId.lastIndexOf('-');
        if (dash < 0) return 1;
        try {
            return Integer.parseInt(raceId.substring(dash + 1));
        } catch (NumberFormatException e) {
            return 1;
        }
    }
}
