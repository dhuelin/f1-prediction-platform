package dev.huelin.pitwallguru.scoring.api;

import java.util.Map;
import java.util.UUID;

/**
 * Published contract of the scoring domain for other domains in this app.
 *
 * Replaces the HTTP calls prediction-service and league-service used to make to
 * GET /scores/balance/{userId}/leagues/{leagueId} and
 * GET /scores/leagues/{leagueId}/average-points. Both endpoints still exist on
 * ScoringController — the web app calls them — but in-app callers no longer go
 * through HTTP to reach them.
 */
public interface ScoringDirectory {

    /** A user's total points balance in a league, used to validate bet stakes. */
    int getBalance(UUID userId, UUID leagueId);

    /** Average total points across a league's members, for mid-season catch-up. */
    int getLeagueAveragePoints(UUID leagueId);

    /** Points per member for one race session in a league; empty until it is scored. */
    Map<UUID, RacePoints> getRacePoints(UUID leagueId, String raceId, String sessionType);

    record RacePoints(int topNPoints, int bonusPoints, int totalPoints) {}
}
