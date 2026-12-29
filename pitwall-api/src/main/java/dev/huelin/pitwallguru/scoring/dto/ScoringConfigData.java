package dev.huelin.pitwallguru.scoring.dto;

import java.math.BigDecimal;
import java.util.List;

public record ScoringConfigData(
    int predictionDepth,
    int exactPositionPoints,
    List<OffsetTier> offsetTiers,
    int inRangePoints,
    BigDecimal betMultiplier,
    boolean fastestLapEnabled,
    boolean dnfDsqDnsEnabled,
    boolean scDeployedEnabled,
    boolean scCountEnabled,
    boolean sprintScoringEnabled,
    Integer maxStakePerBet,
    boolean seasonPicksEnabled,
    int seasonPickPoints
) {
    /** Season picks on, 20 points a pick: the defaults of a new league. */
    public ScoringConfigData(int predictionDepth, int exactPositionPoints, List<OffsetTier> offsetTiers,
                             int inRangePoints, BigDecimal betMultiplier, boolean fastestLapEnabled,
                             boolean dnfDsqDnsEnabled, boolean scDeployedEnabled, boolean scCountEnabled,
                             boolean sprintScoringEnabled, Integer maxStakePerBet) {
        this(predictionDepth, exactPositionPoints, offsetTiers, inRangePoints, betMultiplier, fastestLapEnabled,
            dnfDsqDnsEnabled, scDeployedEnabled, scCountEnabled, sprintScoringEnabled, maxStakePerBet, true, 20);
    }
}
