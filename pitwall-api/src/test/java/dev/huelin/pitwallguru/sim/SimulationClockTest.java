package dev.huelin.pitwallguru.sim;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SimulationClockTest {

    /** A base clock the test moves by hand, standing in for real time. */
    static class ManualClock extends Clock {
        Instant now = Instant.parse("2026-12-10T12:00:00Z");
        @Override public Instant instant() { return now; }
        @Override public java.time.ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId zone) { return this; }
    }

    @Test
    void startsAtTheGivenMoment_andKeepsRunningWithRealTime() {
        ManualClock real = new ManualClock();
        SimulationClock sim = new SimulationClock(real, Instant.parse("2026-03-06T00:00:00Z"));

        assertThat(sim.instant()).isEqualTo(Instant.parse("2026-03-06T00:00:00Z"));
        real.now = real.now.plusSeconds(90);
        assertThat(sim.instant()).isEqualTo(Instant.parse("2026-03-06T00:01:30Z"));
    }

    @Test
    void setToAndAdvance() {
        SimulationClock sim = new SimulationClock(new ManualClock());
        sim.setTo(Instant.parse("2026-03-07T05:00:00Z"));
        sim.advance(Duration.ofHours(3));
        assertThat(sim.instant()).isEqualTo(Instant.parse("2026-03-07T08:00:00Z"));
        assertThat(sim.getZone()).isEqualTo(ZoneOffset.UTC);
    }

    @Test
    void advance_refusesToGoBack() {
        SimulationClock sim = new SimulationClock(new ManualClock());
        assertThatThrownBy(() -> sim.advance(Duration.ofMinutes(-1)))
            .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void zonedView_followsTheSimulatedTime() {
        SimulationClock sim = new SimulationClock(new ManualClock(), Instant.parse("2026-03-06T00:00:00Z"));
        Clock zurich = sim.withZone(java.time.ZoneId.of("Europe/Zurich"));
        sim.advance(Duration.ofHours(1));
        assertThat(zurich.instant()).isEqualTo(Instant.parse("2026-03-06T01:00:00Z"));
        assertThat(zurich.getZone()).isEqualTo(java.time.ZoneId.of("Europe/Zurich"));
    }
}
