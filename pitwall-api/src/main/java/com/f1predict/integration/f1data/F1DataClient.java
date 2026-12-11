package com.f1predict.integration.f1data;

import com.f1predict.f1data.model.Race;
import com.f1predict.f1data.model.Session;
import com.f1predict.f1data.repository.RaceRepository;
import com.f1predict.f1data.repository.SessionRepository;
import com.f1predict.f1data.service.LiveSessionService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * The prediction and scoring domains' view of the F1 data domain.
 *
 * Was an HTTP client for f1-data-service while that ran as its own process.
 * It now calls the same code in-process; the method contracts are unchanged,
 * including failing open: a problem reading F1 data must not block a
 * prediction submission or abandon a scoring run.
 */
@Component
public class F1DataClient {

    private static final Logger log = LoggerFactory.getLogger(F1DataClient.class);

    private final RaceRepository raceRepository;
    private final LiveSessionService liveSessionService;
    private final SessionRepository sessionRepository;

    public F1DataClient(RaceRepository raceRepository, LiveSessionService liveSessionService,
                        SessionRepository sessionRepository) {
        this.raceRepository = raceRepository;
        this.sessionRepository = sessionRepository;
        this.liveSessionService = liveSessionService;
    }

    /**
     * When predictions for a session close: RACE at the start of qualifying,
     * SPRINT at the start of sprint qualifying (on 2024+ sprint weekends the
     * sprint runs before Grand Prix qualifying). Falls back to the qualifying
     * deadline when a race has no sprint-qualifying session. Null when unknown
     * or unreadable (fail open, like getQualifyingDeadline).
     */
    public Instant getPredictionDeadline(String raceId, String sessionType) {
        if ("SPRINT".equals(sessionType)) {
            Instant shootout = sprintQualifyingStart(raceId);
            if (shootout != null) return shootout;
        }
        return getQualifyingDeadline(raceId);
    }

    /** Start of sprint qualifying, or null when the race has none or F1 data cannot be read. */
    private Instant sprintQualifyingStart(String raceId) {
        try {
            return sessionRepository
                .findByRaceIdAndSessionType(raceId, Session.SessionType.SPRINT_SHOOTOUT).stream()
                .map(Session::getScheduledAt)
                .min(Instant::compareTo)
                .orElse(null);
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for sprint deadline, using qualifying. raceId={}", raceId, e);
            return null;
        }
    }

    /**
     * Returns the qualifying deadline for the race, or null if the race is unknown
     * or cannot be read (fail open: the caller allows the submission / scores
     * everything).
     */
    public Instant getQualifyingDeadline(String raceId) {
        try {
            return raceRepository.findById(raceId).map(Race::getQualifyingDeadline).orElse(null);
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for deadline check, failing open. raceId={}", raceId, e);
            return null;
        }
    }

    /**
     * The owner's ruling on a race or sprint (#192): NORMAL, HALF_POINTS or
     * CANCELLED. NORMAL when unknown or unreadable (fail open: score in full).
     */
    public Session.Ruling getRuling(String raceId, String sessionType) {
        try {
            return sessionRepository.findByRaceIdAndSessionType(raceId, Session.SessionType.valueOf(sessionType))
                .stream().map(Session::getRuling).findFirst().orElse(Session.Ruling.NORMAL);
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for ruling, scoring in full. raceId={}", raceId, e);
            return Session.Ruling.NORMAL;
        }
    }

    /**
     * Prediction deadlines (RACE, and SPRINT on sprint weekends) that fall
     * between from and to, inclusive. A sprint without a sprint-qualifying
     * session is left out: its deadline would be the RACE one. Empty when F1
     * data cannot be read.
     */
    public List<PredictionDeadline> predictionDeadlinesBetween(Instant from, Instant to) {
        List<PredictionDeadline> deadlines = new ArrayList<>();
        try {
            // Deadlines are at most a few days before the race (sprint qualifying on Friday).
            for (Race race : raceRepository.findByRaceDateBetween(from, to.plus(Duration.ofDays(7)))) {
                addIfBetween(deadlines, race, "RACE", race.getQualifyingDeadline(), from, to);
                if (race.isSprintWeekend()) {
                    addIfBetween(deadlines, race, "SPRINT", sprintQualifyingStart(race.getId()), from, to);
                }
            }
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for upcoming deadlines", e);
        }
        return deadlines;
    }

    private static void addIfBetween(List<PredictionDeadline> out, Race race, String sessionType,
                                     Instant deadline, Instant from, Instant to) {
        if (deadline != null && !deadline.isBefore(from) && !deadline.isAfter(to)) {
            out.add(new PredictionDeadline(race.getId(), race.getRaceName(), sessionType, deadline));
        }
    }

    /**
     * Returns the current live driver positions, sorted by position ascending.
     * Returns an empty list when no session is active or OpenF1 cannot be reached.
     */
    public List<LivePositionData> getLivePositions() {
        try {
            return liveSessionService.currentDriverPositions().stream()
                .map(p -> new LivePositionData(p.driverNumber(), p.driverCode(), p.position()))
                .toList();
        } catch (RuntimeException e) {
            log.warn("Live positions unavailable, projected score skipped", e);
            return Collections.emptyList();
        }
    }
}
