package com.f1predict.scoring.dto;

import java.util.UUID;

/** totalPoints includes seasonPoints, the season picks' points (#216), shown as their own line. */
public record StandingEntry(UUID userId, int totalPoints, int rank, int seasonPoints) {}
