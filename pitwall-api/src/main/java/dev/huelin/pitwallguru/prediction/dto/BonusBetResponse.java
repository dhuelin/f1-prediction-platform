package dev.huelin.pitwallguru.prediction.dto;

import dev.huelin.pitwallguru.prediction.model.BetType;
import java.util.UUID;

public record BonusBetResponse(
    UUID id,
    BetType betType,
    int stake,
    String betValue
) {}
