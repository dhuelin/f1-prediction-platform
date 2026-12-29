package dev.huelin.pitwallguru.league.dto;

import java.util.UUID;

/** What a logged-out visitor sees on an invite link: enough to decide to join. */
public record InvitePreviewResponse(
    UUID leagueId,
    String name,
    String visibility,
    long memberCount
) {}
