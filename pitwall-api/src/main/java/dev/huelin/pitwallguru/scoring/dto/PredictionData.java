package dev.huelin.pitwallguru.scoring.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record PredictionData(
    UUID userId,
    String sessionType,
    List<String> rankedDriverCodes,
    List<BetData> bets,
    Instant updatedAt
) {}
