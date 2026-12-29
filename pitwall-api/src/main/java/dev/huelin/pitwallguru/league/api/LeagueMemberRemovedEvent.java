package dev.huelin.pitwallguru.league.api;

import java.util.UUID;

/**
 * A member left a league or was removed by its admin. Published inside the
 * league transaction; scoring drops the member's scores and standing for that
 * league so they disappear from its table.
 */
public record LeagueMemberRemovedEvent(UUID leagueId, UUID userId) {}
