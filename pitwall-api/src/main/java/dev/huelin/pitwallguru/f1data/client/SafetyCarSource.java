package dev.huelin.pitwallguru.f1data.client;

import dev.huelin.pitwallguru.f1data.model.Session;

import java.time.Instant;
import java.util.OptionalInt;

/**
 * Safety cars deployed in a finished race or sprint. Live: {@link OpenF1SafetyCarSource}.
 * The season simulation has its own (its recorded seasons carry no safety-car data).
 */
public interface SafetyCarSource {

    /** Empty when the count can't be read (yet). */
    OptionalInt count(int season, Session.SessionType type, Instant scheduledAt);
}
