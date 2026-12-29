package dev.huelin.pitwallguru.auth.service;

import dev.huelin.pitwallguru.edge.TokenBucketLimiter;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.time.Clock;
import java.util.Arrays;
import java.util.Locale;

/**
 * Slows down password guessing against one account, on top of the per-address
 * limit in nginx: 10 attempts back-to-back, then one a minute.
 *
 * Counted per account and address together, never per account alone: that would
 * let anyone who knows an email lock its owner out by failing on purpose.
 */
@Component
public class LoginThrottle {

    private final TokenBucketLimiter limiter = new TokenBucketLimiter(1 / 60.0, 10, 1, Clock.systemUTC());

    /** True if this sign-in attempt may go ahead. */
    public boolean allow(String email, String address) {
        return limiter.tryAcquire(email.trim().toLowerCase(Locale.ROOT) + "|" + network(address));
    }

    /** An IPv6 client usually owns a whole /64, so that counts as one address. */
    static String network(String address) {
        if (!address.contains(":")) return address;
        try {
            // A literal, so no DNS lookup.
            byte[] bytes = InetAddress.getByName(address).getAddress();
            return bytes.length == 16 ? Arrays.toString(Arrays.copyOf(bytes, 8)) : address;
        } catch (UnknownHostException e) {
            return address;
        }
    }

    @Scheduled(fixedDelay = 600_000)
    void evictIdle() {
        limiter.evictFull();
    }
}
