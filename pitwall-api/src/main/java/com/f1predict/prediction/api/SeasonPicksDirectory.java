package com.f1predict.prediction.api;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Season picks (#216) as the scoring domain reads them. Implemented by SeasonPredictionService. */
public interface SeasonPicksDirectory {

    record SeasonPicks(UUID userId, List<String> drivers, List<String> constructors, Instant updatedAt) {}

    /** Every player's picks for a season. */
    List<SeasonPicks> getSeasonPicks(int season);

    /**
     * When season picks close: predictions for the opener's Grand Prix lock at its
     * qualifying, and so do season picks. Null when the calendar isn't known yet.
     */
    java.time.Instant lockTime(int season);
}
