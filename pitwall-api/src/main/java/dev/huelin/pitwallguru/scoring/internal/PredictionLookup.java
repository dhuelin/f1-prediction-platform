package dev.huelin.pitwallguru.scoring.internal;

import dev.huelin.pitwallguru.prediction.api.PredictionDirectory;
import dev.huelin.pitwallguru.prediction.dto.InternalPredictionResponse;
import dev.huelin.pitwallguru.scoring.dto.BetData;
import dev.huelin.pitwallguru.scoring.dto.PredictionData;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Reads locked predictions for scoring.
 *
 * Was an HTTP call to prediction-service; now a direct call into the prediction
 * domain, mapping its response onto the scoring domain's own DTOs. The mapping
 * lives here so the scoring engines keep working against PredictionData.
 */
@Component
public class PredictionLookup {

    private final PredictionDirectory predictions;

    public PredictionLookup(PredictionDirectory predictions) {
        this.predictions = predictions;
    }

    /** Locks the predictions still open for a race session; only scoring calls this. */
    public int lockRemaining(String raceId, String sessionType) {
        return predictions.lockRemaining(raceId, sessionType);
    }

    public List<PredictionData> getPredictions(String raceId, String sessionType) {
        return predictions.getLockedPredictions(raceId, sessionType).stream()
            .map(PredictionLookup::toData)
            .toList();
    }

    /** These players' predictions, for a league that is watching live. */
    public List<PredictionData> getPredictions(String raceId, String sessionType, Collection<UUID> userIds) {
        return predictions.getPredictions(raceId, sessionType, userIds).stream()
            .map(PredictionLookup::toData)
            .toList();
    }

    /** One player's prediction, without reading everyone else's. */
    public Optional<PredictionData> findPrediction(UUID userId, String raceId, String sessionType) {
        return predictions.findPrediction(userId, raceId, sessionType).map(PredictionLookup::toData);
    }

    private static PredictionData toData(InternalPredictionResponse p) {
        return new PredictionData(
            p.userId(),
            p.sessionType(),
            p.rankedDriverCodes(),
            p.bets().stream()
                .map(b -> new BetData(b.betType(), b.stake(), b.betValue()))
                .toList(),
            p.updatedAt());
    }
}
