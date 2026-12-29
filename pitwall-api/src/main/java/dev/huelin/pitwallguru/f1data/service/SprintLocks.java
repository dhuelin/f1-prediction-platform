package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.repository.SessionRepository;
import org.springframework.stereotype.Component;

import java.time.Instant;

/**
 * When sprint predictions lock: the start of sprint qualifying, or the
 * qualifying deadline where that session isn't known. The same rule the
 * prediction domain enforces (F1DataClient.getPredictionDeadline), exposed on
 * the race so the apps can show it (#221). Also the sprint's own start, for the
 * weekend schedule on Home (#356).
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
        Instant sprintQualifying = scheduledAt(race, Session.SessionType.SPRINT_SHOOTOUT);
        return sprintQualifying != null ? sprintQualifying : race.getQualifyingDeadline();
    }

    /** When the sprint itself starts (#356); null for a weekend without one, or while unknown. */
    public Instant startOf(Race race) {
        if (!race.isSprintWeekend()) return null;
        return scheduledAt(race, Session.SessionType.SPRINT);
    }

    private Instant scheduledAt(Race race, Session.SessionType type) {
        return sessionRepository.findByRaceIdAndSessionType(race.getId(), type).stream()
            .map(Session::getScheduledAt)
            .filter(java.util.Objects::nonNull)
            .min(Instant::compareTo)
            .orElse(null);
    }
}
