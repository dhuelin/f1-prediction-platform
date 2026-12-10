package com.f1predict.edge;

import java.time.Clock;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * In-memory token buckets, one per key.
 *
 * Replaces Spring Cloud Gateway's Redis rate limiter. With one app instance
 * there is nothing to share the counts with, so memory is enough; a restart
 * resets every bucket to full, which only ever errs towards letting a user in.
 */
final class TokenBucketLimiter {

    private final double refillPerSecond;
    private final double capacity;
    private final double cost;
    private final Clock clock;
    private final Map<String, Bucket> buckets = new ConcurrentHashMap<>();

    private static final class Bucket {
        double tokens;
        long lastMillis;
        Bucket(double tokens, long now) { this.tokens = tokens; this.lastMillis = now; }
    }

    /**
     * @param refillPerSecond tokens added per second
     * @param capacity        the most tokens a bucket holds (the burst)
     * @param cost            tokens one request takes
     */
    TokenBucketLimiter(double refillPerSecond, double capacity, double cost, Clock clock) {
        this.refillPerSecond = refillPerSecond;
        this.capacity = capacity;
        this.cost = cost;
        this.clock = clock;
    }

    /** True if the request may go ahead; takes its tokens if so. */
    boolean tryAcquire(String key) {
        long now = clock.millis();
        Bucket b = buckets.computeIfAbsent(key, k -> new Bucket(capacity, now));
        synchronized (b) {
            double elapsed = Math.max(0, now - b.lastMillis) / 1000.0;
            b.tokens = Math.min(capacity, b.tokens + elapsed * refillPerSecond);
            b.lastMillis = now;
            if (b.tokens < cost) {
                return false;
            }
            b.tokens -= cost;
            return true;
        }
    }

    /** Drops buckets that have refilled completely: they hold no state worth keeping. */
    void evictFull() {
        long now = clock.millis();
        buckets.entrySet().removeIf(e -> {
            Bucket b = e.getValue();
            synchronized (b) {
                double elapsed = Math.max(0, now - b.lastMillis) / 1000.0;
                return b.tokens + elapsed * refillPerSecond >= capacity;
            }
        });
    }

    int size() {
        return buckets.size();
    }
}
