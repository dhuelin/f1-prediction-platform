package com.f1predict.league.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.time.Instant;
import java.util.UUID;

/**
 * A league member as shown in the app. {@code username} is null when the auth
 * service is unreachable, so clients should fall back to a placeholder name.
 */
public record LeagueMemberResponse(
    UUID userId,
    String username,
    @JsonProperty("isAdmin") boolean isAdmin,
    Instant joinedAt
) {}
