package dev.huelin.pitwallguru.prediction.dto;

import java.time.Instant;
import java.util.List;

/**
 * The caller's season picks (#216). drivers and constructors are empty when there
 * are none yet; lockedAt is null while the opener's first qualifying time is unknown.
 * driverOptions and constructorOptions are what can be picked: the season's
 * drivers, or lineupSeason's (last season's) until the new line-up is published.
 */
public record SeasonPicksResponse(
    int season,
    List<String> drivers,
    List<String> constructors,
    Instant lockedAt,
    boolean locked,
    Instant updatedAt,
    List<DriverOption> driverOptions,
    List<String> constructorOptions,
    int lineupSeason
) {
    public record DriverOption(String code, String name, String team) {}
}
