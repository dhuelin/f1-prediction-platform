package dev.huelin.pitwallguru.scoring.dto;

import java.util.UUID;

/** One league member's live projection; username is for the live leaderboard (#181). */
public record ProjectedStandingEntry(
    UUID userId,
    String username,
    int projectedRacePoints,
    int currentLeaguePoints
) {}
