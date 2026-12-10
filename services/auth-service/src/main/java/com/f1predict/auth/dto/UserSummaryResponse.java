package com.f1predict.auth.dto;

import java.util.UUID;

/** Public-safe identity of a user (no email), for other services to show names. */
public record UserSummaryResponse(UUID id, String username) {}
