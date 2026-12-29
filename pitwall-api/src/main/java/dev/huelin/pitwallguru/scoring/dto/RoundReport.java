package dev.huelin.pitwallguru.scoring.dto;

import java.util.List;
import java.util.UUID;

/**
 * How the last scored round went for one player (#355).
 *
 * @param bestPick the pick that earned most; null without a scoring pick or when the result can't be read
 */
public record RoundReport(String raceId, List<LeagueRound> leagues, BestPick bestPick) {

    /**
     * The round in one league, race and sprint summed.
     *
     * @param points  the player's points; null when they have no score in this round
     * @param rank    their place in this round alone (ties share it); null without a score
     * @param tied    whether another player has the same points
     * @param players how many players have a score in this round
     * @param average average points of those players, rounded
     */
    public record LeagueRound(UUID leagueId, Integer points, Integer rank, boolean tied, int players, int average, int best) {}

    /** @param sessionType "RACE" or "SPRINT" */
    public record BestPick(String sessionType, String driverCode, int predictedPosition, int finishPosition) {}
}
