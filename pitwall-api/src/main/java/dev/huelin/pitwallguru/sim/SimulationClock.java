package dev.huelin.pitwallguru.sim;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.concurrent.atomic.AtomicReference;

/**
 * The clock of a season simulation: real time shifted by an offset that can be
 * moved. Time keeps running between moves, so polling windows and countdowns
 * behave as on a real weekend; {@link #setTo} jumps to a moment of the replayed
 * season and {@link #advance} skips ahead.
 *
 * Only exists when pitwall.sim.enabled=true (see SimulationConfig). Production
 * uses {@code Clock.systemUTC()}.
 */
public class SimulationClock extends Clock {

    private final Clock base;
    private final AtomicReference<Duration> offset = new AtomicReference<>(Duration.ZERO);

    public SimulationClock(Clock base) {
        this.base = base;
    }

    public SimulationClock(Clock base, Instant start) {
        this(base);
        setTo(start);
    }

    /** Jumps to a moment of the replayed season; may go back, e.g. to replay from the start. */
    public void setTo(Instant simulatedNow) {
        offset.set(Duration.between(base.instant(), simulatedNow));
    }

    public void advance(Duration by) {
        if (by.isNegative()) throw new IllegalArgumentException("The simulated clock only moves forward");
        offset.updateAndGet(o -> o.plus(by));
    }

    @Override
    public Instant instant() {
        return base.instant().plus(offset.get());
    }

    @Override
    public ZoneId getZone() {
        return ZoneOffset.UTC;
    }

    /** A view in another zone that still follows setTo and advance. */
    @Override
    public Clock withZone(ZoneId zone) {
        SimulationClock source = this;
        return new Clock() {
            @Override public ZoneId getZone() { return zone; }
            @Override public Clock withZone(ZoneId other) { return source.withZone(other); }
            @Override public Instant instant() { return source.instant(); }
        };
    }
}
