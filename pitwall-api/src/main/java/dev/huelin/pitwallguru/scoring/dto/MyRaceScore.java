package dev.huelin.pitwallguru.scoring.dto;

import dev.huelin.pitwallguru.scoring.model.RaceScore;

import java.util.UUID;

/** The signed-in user's points for one session of one race in one league (#181). */
public record MyRaceScore(
    String raceId,
    UUID leagueId,
    String sessionType,
    int topNPoints,
    int bonusPoints,
    int totalPoints,
    boolean partialDistance,
    boolean cancelled
) {
    public static MyRaceScore of(RaceScore s) {
        return new MyRaceScore(s.getRaceId(), s.getLeagueId(), s.getSessionType(),
            s.getTopNPoints(), s.getBonusPoints(), s.getTotalPoints(),
            s.isPartialDistance(), s.isCancelled());
    }
}
