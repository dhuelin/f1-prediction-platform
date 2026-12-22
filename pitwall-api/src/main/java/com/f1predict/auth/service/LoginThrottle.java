package com.f1predict.auth.service;

import com.f1predict.edge.TokenBucketLimiter;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.util.Locale;

/**
 * Slows down password guessing against one account, on top of the per-address
 * limit in nginx.
 *
 * <ul>
 *   <li>Per account and address: 10 attempts back-to-back, then one a minute.</li>
 *   <li>Per account from anywhere: 60 back-to-back, then 10 a minute, for guesses
 *       spread over many addresses.</li>
 * </ul>
 *
 * The first limit is checked first, so a single address runs out long before it
 * could use up the second one and keep the account's owner from signing in.
 */
@Component
public class LoginThrottle {

    private final TokenBucketLimiter perAddress;
    private final TokenBucketLimiter perAccount;

    public LoginThrottle() {
        this(Clock.systemUTC());
    }

    LoginThrottle(Clock clock) {
        perAddress = new TokenBucketLimiter(1 / 60.0, 10, 1, clock);
        perAccount = new TokenBucketLimiter(10 / 60.0, 60, 1, clock);
    }

    /** True if this sign-in attempt may go ahead. */
    public boolean allow(String email, String address) {
        String account = email.trim().toLowerCase(Locale.ROOT);
        return perAddress.tryAcquire(account + "|" + address) && perAccount.tryAcquire(account);
    }

    @Scheduled(fixedDelay = 600_000)
    void evictIdle() {
        perAddress.evictFull();
        perAccount.evictFull();
    }
}
