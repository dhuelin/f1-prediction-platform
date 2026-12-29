package dev.huelin.pitwallguru.scoring.dto;

import java.util.UUID;

/** The signed-in user's row in one league's table, without the rest of the table (#410). */
public record MyLeagueTotal(
    UUID leagueId,
    int totalPoints,
    int rank,
    /** Rows in the table. */
    long players
) {}
