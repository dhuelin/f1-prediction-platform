package dev.huelin.pitwallguru.league.api;

import java.util.UUID;

/**
 * A user joined a league. Published inside the league transaction; scoring adds
 * them to the league's standings with their catch-up points straight away (#203).
 */
public record LeagueMemberJoinedEvent(UUID leagueId, UUID userId, int catchUpPoints) {}
