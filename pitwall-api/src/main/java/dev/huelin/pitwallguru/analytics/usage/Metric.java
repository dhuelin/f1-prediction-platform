package dev.huelin.pitwallguru.analytics.usage;

import java.util.Map;

/**
 * What is counted, as people per day. ACTIVE is any signed-in request; the rest
 * are single endpoints that stand for a feature. Pick endpoints only a person's
 * own action calls: Home loads standings and scores by itself, so counting
 * those would say nothing about interest in them.
 */
public enum Metric {
    ACTIVE,
    PICKS_SAVED,
    BETS_SAVED,
    SEASON_PICKS_SAVED,
    LIVE_FOLLOWED,
    LEAGUE_PICKS_VIEWED,
    LEAGUE_CREATED,
    LEAGUE_JOINED;

    /** Request attribute a controller sets when the call did nothing worth counting as its feature. */
    public static final String NOT_A_USE = "usage.not-a-use";

    /** "METHOD route pattern" (as in the controllers' mappings) to feature. */
    static final Map<String, Metric> BY_ROUTE = Map.ofEntries(
        Map.entry("POST /predictions/{raceId}", PICKS_SAVED),
        Map.entry("PUT /predictions/{raceId}", PICKS_SAVED),
        Map.entry("POST /predictions/{raceId}/bets", BETS_SAVED),
        Map.entry("PUT /predictions/{raceId}/bets", BETS_SAVED),
        Map.entry("PUT /predictions/season/{season}", SEASON_PICKS_SAVED),
        Map.entry("GET /f1/live/race-state", LIVE_FOLLOWED),
        Map.entry("GET /leagues/{leagueId}/races/{raceId}/picks", LEAGUE_PICKS_VIEWED),
        Map.entry("POST /leagues", LEAGUE_CREATED),
        Map.entry("POST /leagues/join", LEAGUE_JOINED),
        Map.entry("POST /leagues/{leagueId}/join", LEAGUE_JOINED));
}
