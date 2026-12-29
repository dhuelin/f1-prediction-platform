package dev.huelin.pitwallguru.league.api;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Published contract of the league domain for other domains in this app.
 *
 * Replaces two HTTP calls scoring-service used to make — to
 * GET /leagues/{id}/internal/members and GET /leagues/{id}/internal/config.
 * Neither endpoint was ever implemented, so both calls 404'd and were swallowed
 * by the client's fail-soft error handling: scoring silently saw zero members
 * and fell back to default scoring rules for every league. Implemented by
 * LeagueService.
 */
public interface LeagueDirectory {

    /** Every member of a league, with the catch-up points granted when they joined. */
    List<LeagueMemberSnapshot> getMembers(UUID leagueId);

    /**
     * The scoring config in force for a season's round: the newest version that
     * starts at or before (season, raceNumber), ordered by season then round
     * (#298). Falls back to the league's earliest version when a change is
     * scheduled but not yet effective, and is empty only when the league has no
     * config rows at all.
     */
    Optional<LeagueScoringConfig> getEffectiveConfig(UUID leagueId, int season, int raceNumber);

    /** Every league that at least one of these users is a member of. */
    Set<UUID> getLeagueIdsOfUsers(Collection<UUID> userIds);

    /** Which of these users are in a league besides the global one. */
    Set<UUID> usersInOwnLeague(Collection<UUID> userIds);

    /**
     * Whether this user may read the league's standings and settings: anyone
     * signed in for a PUBLIC league, members only for a PRIVATE one. False when
     * the league doesn't exist.
     */
    boolean canView(UUID leagueId, UUID userId);

    /** The league's name, empty when it doesn't exist. */
    Optional<String> getName(UUID leagueId);

    /** Replaces an offensive name with a neutral one (#387) and returns it. Not for the global league. */
    String resetName(UUID leagueId);
}
