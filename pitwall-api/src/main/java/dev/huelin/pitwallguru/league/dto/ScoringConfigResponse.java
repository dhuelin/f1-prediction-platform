package dev.huelin.pitwallguru.league.dto;

import java.math.BigDecimal;
import java.util.UUID;

public record ScoringConfigResponse(
    UUID id,
    int effectiveFromSeason,
    int effectiveFromRace,
    int predictionDepth,
    int exactPositionPoints,
    String offsetTiers,
    int inRangePoints,
    BigDecimal betMultiplier,
    String activeBets,
    boolean sprintScoringEnabled,
    Integer maxStakePerBet,
    boolean seasonPicksEnabled,
    int seasonPickPoints
) {}
