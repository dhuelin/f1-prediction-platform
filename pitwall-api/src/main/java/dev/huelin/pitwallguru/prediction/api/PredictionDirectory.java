package dev.huelin.pitwallguru.prediction.api;

import dev.huelin.pitwallguru.prediction.dto.InternalPredictionResponse;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Published contract of the prediction domain for other domains in this app.
 *
 * Replaces the HTTP call scoring-service used to make to
 * GET /predictions/{raceId}/internal/all. Implemented by PredictionService.
 */
public interface PredictionDirectory {

    /** All locked predictions for a race and session type ("RACE" or "SPRINT"). */
    List<InternalPredictionResponse> getLockedPredictions(String raceId, String sessionType);

    /**
     * Locks every prediction still open for a race and session type and returns how
     * many it locked. Scoring calls it first: once a session has results its
     * predictions are final, even if the lock at qualifying was missed (no
     * qualifying results, or both events handled at the same time).
     */
    int lockRemaining(String raceId, String sessionType);

    /**
     * These players' predictions for a race and session type, locked or not. For
     * showing a league's picks once the session's deadline has passed (#215); callers
     * check the deadline.
     */
    List<InternalPredictionResponse> getPredictions(String raceId, String sessionType, Collection<UUID> userIds);

    /** One player's prediction for a race and session type, locked or not. */
    Optional<InternalPredictionResponse> findPrediction(UUID userId, String raceId, String sessionType);

    /** Users who have a prediction (locked or not) for a race and session type. */
    Set<UUID> usersWithPrediction(String raceId, String sessionType);

    /** For how many races each of these players saved a prediction, sprint or Grand Prix; none is missing, not 0. */
    Map<UUID, Integer> countRacesPredicted(Collection<UUID> userIds);
}
