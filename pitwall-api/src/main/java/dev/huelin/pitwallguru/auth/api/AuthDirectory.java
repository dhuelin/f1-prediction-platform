package dev.huelin.pitwallguru.auth.api;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Published contract of the auth domain for other domains in this app.
 *
 * The league domain needs usernames to render a member list. Before the services
 * were consolidated that would have meant another HTTP hop to auth-service (and
 * an endpoint that did not exist); it is now a direct call. Implemented by
 * AuthDirectoryService.
 */
public interface AuthDirectory {

    /**
     * Usernames for the given user ids. Ids with no matching user are omitted
     * rather than returned as null, so callers must tolerate a shorter list.
     */
    List<UserSummary> getUsers(Collection<UUID> userIds);

    /** Whether the account still exists. False once it has been deleted. */
    boolean exists(UUID userId);

    /** The account's email address (normalised, lower case), empty once it has been deleted. */
    Optional<String> email(UUID userId);

    /** Replaces an offensive name with a made-up one; the app asks for a new one (#387). Returns it. */
    String resetUsername(UUID userId);

    /** Every account's id, for adding all players to the global league (#316). */
    List<UUID> allUserIds();

    /** How many accounts exist. */
    long countUsers();

    /** Accounts created at or after the given time, by id, with their sign-up time (usage analytics, #351). */
    Map<UUID, Instant> signUpsSince(Instant since);
}
