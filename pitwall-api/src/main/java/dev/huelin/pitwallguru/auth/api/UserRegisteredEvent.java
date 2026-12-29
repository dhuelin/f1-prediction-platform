package dev.huelin.pitwallguru.auth.api;

import java.util.UUID;

/**
 * Published when an account is created, by email sign-up or a first Google or
 * Apple sign-in. Listeners should act after the creating transaction commits.
 */
public record UserRegisteredEvent(UUID userId) {}
