package dev.huelin.pitwallguru.scoring.dto;

import java.util.UUID;

/**
 * totalPoints includes seasonPoints, the season picks' points (#216), shown as their own line.
 *
 * @param lastRoundPoints points from the league's last scored round, race and sprint together;
 *                        null when the player has no score in it (#353)
 * @param rankChange      places gained (positive) or lost in that round; null when there is
 *                        no earlier round of theirs to compare with
 */
public record StandingEntry(UUID userId, int totalPoints, int rank, int seasonPoints,
                            Integer lastRoundPoints, Integer rankChange) {}
