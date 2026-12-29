package dev.huelin.pitwallguru.league.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

public record UpdateScoringConfigRequest(
    @NotNull @Min(1) @Max(20) Integer predictionDepth, // a prediction holds at most 20 drivers
    @NotNull @Min(0) @Max(100) Integer exactPositionPoints,
    String offsetTiers,       // JSON string, null = keep existing
    @NotNull @Min(0) @Max(100) Integer inRangePoints,
    @DecimalMin("1.0") @DecimalMax("10.0") BigDecimal betMultiplier,  // NUMERIC(3,1)
    String activeBets,        // JSON string, null = keep existing
    Boolean sprintScoringEnabled,
    @Min(1) @Max(1_000_000) Integer maxStakePerBet,   // null = unlimited
    Boolean seasonPicksEnabled,       // null = keep existing
    @Min(0) @Max(100) Integer seasonPickPoints  // null = keep existing
) {}
