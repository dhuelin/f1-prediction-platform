package com.f1predict.f1data.service;

import com.f1predict.f1data.model.Race;
import com.f1predict.f1data.model.Session;
import com.f1predict.f1data.repository.SessionRepository;
import org.springframework.stereotype.Component;

import java.time.Instant;

/**
 * When sprint predictions lock: the start of sprint qualifying, or the
 * qualifying deadline where that session isn't known. The same rule the
 * prediction domain enforces (F1DataClient.getPredictionDeadline), exposed on
 * the race so the apps can show it (#221).
 */
@Component
public class SprintLocks {

    private final SessionRepository sessionRepository;

    public SprintLocks(SessionRepository sessionRepository) {
        this.sessionRepository = sessionRepository;
    }

    /** Null for a weekend without a sprint. */
    public Instant lockOf(Race race) {
        if (!race.isSprintWeekend()) return null;
        return sessionRepository
            .findByRaceIdAndSessionType(race.getId(), Session.SessionType.SPRINT_SHOOTOUT).stream()
            .map(Session::getScheduledAt)
            .filter(java.util.Objects::nonNull)
            .min(Instant::compareTo)
            .orElse(race.getQualifyingDeadline());
    }
}
