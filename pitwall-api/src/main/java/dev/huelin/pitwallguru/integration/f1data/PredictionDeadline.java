package dev.huelin.pitwallguru.integration.f1data;

import java.time.Instant;

/** When predictions for one session of a race weekend close ("RACE" or "SPRINT"). */
public record PredictionDeadline(String raceId, String raceName, String sessionType, Instant deadline) {}
