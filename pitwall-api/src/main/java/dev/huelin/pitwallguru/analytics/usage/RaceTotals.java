package dev.huelin.pitwallguru.analytics.usage;

import java.time.Instant;

/**
 * How many people play, race by race: counts only, never who. A race is null when there is none.
 *
 * @param latest     the last Grand Prix that has started
 * @param previous   the one before it
 * @param next       the next one to start, with the picks saved so far
 * @param returned   people of the previous race who also predicted the latest
 * @param returnedOf how many there are to compare it with: without those who objected to being followed
 * @param newPlayers accounts created in the last 7 days
 */
public record RaceTotals(Race latest, Race previous, Race next, int returned, int returnedOf, int newPlayers) {

    /** @param people how many predicted the Grand Prix or its sprint */
    public record Race(String raceId, String name, Instant startsAt, int people) {}
}
