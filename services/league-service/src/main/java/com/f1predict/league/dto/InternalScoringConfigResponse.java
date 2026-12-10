package com.f1predict.league.dto;

import com.fasterxml.jackson.databind.JsonNode;

import java.math.BigDecimal;

/**
 * Service-to-service scoring config, consumed by scoring-service.
 * Unlike {@link ScoringConfigResponse}, offsetTiers and activeBets are real JSON
 * (not JSON-encoded strings) so the consumer can read them as structured data.
 */
public record InternalScoringConfigResponse(
    int effectiveFromRace,
    int predictionDepth,
    int exactPositionPoints,
    JsonNode offsetTiers,
    int inRangePoints,
    BigDecimal betMultiplier,
    JsonNode activeBets,
    boolean sprintScoringEnabled,
    Integer maxStakePerBet
) {}
