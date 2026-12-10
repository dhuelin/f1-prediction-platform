package com.f1predict.league.dto;

import java.util.UUID;

/** Service-to-service view of a league member, consumed by scoring-service. */
public record InternalMemberResponse(UUID userId, int catchUpPoints) {}
