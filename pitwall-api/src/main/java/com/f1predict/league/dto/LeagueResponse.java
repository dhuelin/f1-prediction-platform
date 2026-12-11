package com.f1predict.league.dto;

import java.util.UUID;

public record LeagueResponse(
    UUID id,
    String name,
    String visibility,
    String inviteCode,  // PRIVATE leagues only, and only for members
    UUID adminUserId,
    long memberCount,
    boolean founding    // created before the founding cutoff (#211)
) {}
