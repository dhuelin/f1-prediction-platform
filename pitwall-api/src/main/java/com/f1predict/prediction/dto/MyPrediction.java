package com.f1predict.prediction.dto;

import java.util.List;

/** One of the signed-in user's predictions of a season (#410). */
public record MyPrediction(
    String raceId,
    String sessionType,
    List<String> rankedDriverCodes,
    /** Picks that finished exactly where they were put; null while there is no result. */
    Integer exact
) {}
