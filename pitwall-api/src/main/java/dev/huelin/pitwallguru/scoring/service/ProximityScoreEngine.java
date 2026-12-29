package dev.huelin.pitwallguru.scoring.service;

import dev.huelin.pitwallguru.scoring.dto.OffsetTier;
import dev.huelin.pitwallguru.scoring.dto.ScoringConfigData;
import dev.huelin.pitwallguru.scoring.dto.DriverResult;
import org.springframework.stereotype.Component;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Pure scoring engine for top-N proximity predictions.
 *
 * For each driver in the user's predicted list (1-based position):
 *   - Exact position match            → exactPositionPoints
 *   - 1 off (|predicted - actual| = 1) → tier1 points (default 7)
 *   - 2 off (|predicted - actual| = 2) → tier2 points (default 2)
 *   - In predicted range, outside tiers → inRangePoints (default 1)
 *   - Driver finished outside top-N     → 0 points
 *   - Driver DNF / not in actual results → 0 points
 */
@Component
public class ProximityScoreEngine {

    /**
     * @param predictedDriverCodes ordered list of predicted driver codes (position 1 = index 0)
     * @param actual               list of DriverResult in finishing order (position 1 = index 0), DNFs excluded
     * @param config               scoring config for this league / race
     * @return total top-N points for this prediction
     */
    public int scoreTopN(List<String> predictedDriverCodes, List<DriverResult> actual, ScoringConfigData config) {
        int depth = config.predictionDepth();

        // Build map: driverCode -> 1-based actual finish position (only classified finishers)
        Map<String, Integer> actualPositions = new HashMap<>();
        for (int i = 0; i < actual.size(); i++) {
            actualPositions.put(actual.get(i).driverCode(), i + 1);
        }

        int total = 0;
        int limit = Math.min(predictedDriverCodes.size(), depth);
        Set<String> counted = new HashSet<>();
        for (int i = 0; i < limit; i++) {
            String driver = predictedDriverCodes.get(i);
            if (!counted.add(driver)) continue; // a driver scores once, at the first position picked
            int predictedPos = i + 1;

            Integer actualPos = actualPositions.get(driver);
            if (actualPos == null) {
                // Driver DNF'd or not in classified results — 0 points
                continue;
            }

            total += pointsFor(predictedPos, actualPos, config);
        }
        return total;
    }

    /** Points for one pick: a driver put in predictedPos who finished in actualPos (both 1-based). */
    public int pointsFor(int predictedPos, int actualPos, ScoringConfigData config) {
        if (predictedPos > config.predictionDepth()) return 0;
        if (actualPos == predictedPos) return config.exactPositionPoints();
        Integer tierPoints = getTierPoints(Math.abs(actualPos - predictedPos), config.offsetTiers());
        if (tierPoints != null) return tierPoints;
        // Finished within the predicted range but outside the tiers; outside it, nothing.
        return actualPos <= config.predictionDepth() ? config.inRangePoints() : 0;
    }

    private Integer getTierPoints(int offset, List<OffsetTier> tiers) {
        // Find the tier with the smallest offset threshold that still covers this offset.
        // "Tightest match" means the most specific tier, not the one with the highest points.
        // This matters for non-monotonic configs (e.g. [{offset:1,pts:5},{offset:2,pts:8}]):
        // a 1-off result should award 5 (tightest covering tier), not 8.
        if (tiers == null) return null;
        OffsetTier best = null;
        for (OffsetTier tier : tiers) {
            if (offset <= tier.offset()) {
                if (best == null || tier.offset() < best.offset()) {
                    best = tier;
                }
            }
        }
        return best != null ? best.points() : null;
    }
}
