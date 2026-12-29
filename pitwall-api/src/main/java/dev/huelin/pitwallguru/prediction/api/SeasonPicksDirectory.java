package dev.huelin.pitwallguru.prediction.api;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Season picks (#216) as the scoring domain reads them. Implemented by SeasonPredictionService. */
public interface SeasonPicksDirectory {

    record SeasonPicks(UUID userId, List<String> drivers, List<String> constructors, Instant updatedAt) {}

    /** Every player's picks for a season. */
    List<SeasonPicks> getSeasonPicks(int season);

    /**
     * When season picks close: at the opener's first qualifying, which is sprint
     * qualifying on a sprint weekend. Null when the calendar isn't known yet.
     */
    java.time.Instant lockTime(int season);
}
