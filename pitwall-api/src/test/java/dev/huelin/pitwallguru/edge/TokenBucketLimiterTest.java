package dev.huelin.pitwallguru.edge;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;

class TokenBucketLimiterTest {

    /** A clock the test moves by hand. */
    private static final class TestClock extends Clock {
        private Instant now = Instant.EPOCH;
        void advance(Duration d) { now = now.plus(d); }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    @Test
    void refillsAtTheConfiguredRate() {
        TestClock clock = new TestClock();
        TokenBucketLimiter limiter = new TokenBucketLimiter(1, 60, 10, clock);
        for (int i = 0; i < 6; i++) assertThat(limiter.tryAcquire("u")).isTrue();
        assertThat(limiter.tryAcquire("u")).isFalse();

        clock.advance(Duration.ofSeconds(9));
        assertThat(limiter.tryAcquire("u")).isFalse();
        clock.advance(Duration.ofSeconds(1));
        assertThat(limiter.tryAcquire("u")).isTrue();
    }

    @Test
    void evictsOnlyBucketsThatHaveRefilled() {
        TestClock clock = new TestClock();
        TokenBucketLimiter limiter = new TokenBucketLimiter(1, 60, 10, clock);
        limiter.tryAcquire("a");
        limiter.evictFull();
        assertThat(limiter.size()).isEqualTo(1);

        clock.advance(Duration.ofSeconds(10));
        limiter.evictFull();
        assertThat(limiter.size()).isZero();
    }
}
