package dev.huelin.pitwallguru.f1data.client;

import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1SessionDto;
import dev.huelin.pitwallguru.f1data.model.Session;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Comparator;
import java.util.Objects;
import java.util.OptionalInt;

/** Finds the session in OpenF1 by name and start time, then counts its safety cars. */
@Component
@Profile("!sim")
public class OpenF1SafetyCarSource implements SafetyCarSource {

    private static final Logger log = LoggerFactory.getLogger(OpenF1SafetyCarSource.class);
    /** Our schedule and OpenF1's may differ a little (late updates, time zones). */
    static final Duration MATCH_WINDOW = Duration.ofHours(6);

    private final OpenF1Client openF1;

    public OpenF1SafetyCarSource(OpenF1Client openF1) {
        this.openF1 = openF1;
    }

    @Override
    public OptionalInt count(int season, Session.SessionType type, Instant scheduledAt) {
        String name = switch (type) {
            case RACE -> "Race";
            case SPRINT -> "Sprint";
            default -> null;
        };
        if (name == null || scheduledAt == null) return OptionalInt.empty();
        try {
            Integer key = openF1.fetchSessions(season).stream()
                .filter(s -> name.equalsIgnoreCase(s.sessionName()) && s.sessionKey() != null)
                .map(s -> new Candidate(s.sessionKey(), start(s)))
                .filter(c -> c.start() != null)
                .filter(c -> Duration.between(c.start(), scheduledAt).abs().compareTo(MATCH_WINDOW) <= 0)
                .min(Comparator.comparing(c -> Duration.between(c.start(), scheduledAt).abs()))
                .map(Candidate::key)
                .orElse(null);
            if (key == null) {
                log.warn("No OpenF1 {} session near {}; safety cars unknown", name, scheduledAt);
                return OptionalInt.empty();
            }
            return OptionalInt.of(SafetyCars.count(Objects.requireNonNull(openF1.fetchRaceControlMessages(key))));
        } catch (RuntimeException e) {
            log.warn("OpenF1 unavailable for safety cars of {} {}: {}", name, scheduledAt, e.getMessage());
            return OptionalInt.empty();
        }
    }

    private record Candidate(int key, Instant start) {}

    /** Null when missing or unreadable, so one bad row doesn't hide the others. */
    private static Instant start(OpenF1SessionDto s) {
        if (s.dateStart() == null) return null;
        try {
            return OffsetDateTime.parse(s.dateStart()).toInstant();
        } catch (java.time.format.DateTimeParseException e) {
            return null;
        }
    }
}
