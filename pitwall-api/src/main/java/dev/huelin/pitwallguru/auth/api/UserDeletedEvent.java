package dev.huelin.pitwallguru.auth.api;

import java.util.UUID;

/**
 * Published (synchronously, inside the deleting transaction) just before a user row
 * is removed. Every domain that stores data keyed by user id listens and erases it,
 * so account deletion is all-or-nothing: if any listener fails, nothing is deleted.
 */
public record UserDeletedEvent(UUID userId) {}
