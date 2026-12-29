package dev.huelin.pitwallguru.edge;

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
public final class TokenBucketLimiter {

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
    public TokenBucketLimiter(double refillPerSecond, double capacity, double cost, Clock clock) {
        this.refillPerSecond = refillPerSecond;
        this.capacity = capacity;
        this.cost = cost;
        this.clock = clock;
    }

    /** True if the request may go ahead; takes its tokens if so. */
    public boolean tryAcquire(String key) {
        long now = clock.millis();
        boolean[] allowed = new boolean[1];
        // compute() runs under the map's lock for this key, so an eviction
        // cannot drop the bucket between reading and updating it.
        buckets.compute(key, (k, b) -> {
            if (b == null) b = new Bucket(capacity, now);
            refill(b, now);
            if (b.tokens >= cost) {
                b.tokens -= cost;
                allowed[0] = true;
            }
            return b;
        });
        return allowed[0];
    }

    private void refill(Bucket b, long now) {
        double elapsed = Math.max(0, now - b.lastMillis) / 1000.0;
        b.tokens = Math.min(capacity, b.tokens + elapsed * refillPerSecond);
        b.lastMillis = now;
    }

    /** Drops buckets that have refilled completely: they hold no state worth keeping. */
    public void evictFull() {
        long now = clock.millis();
        for (String key : buckets.keySet()) {
            buckets.computeIfPresent(key, (k, b) -> {
                refill(b, now);
                return b.tokens >= capacity ? null : b;
            });
        }
    }

    int size() {
        return buckets.size();
    }
}
