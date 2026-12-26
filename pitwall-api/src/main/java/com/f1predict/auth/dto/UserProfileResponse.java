package com.f1predict.auth.dto;

import java.time.Instant;
import java.util.UUID;

public record UserProfileResponse(
    UUID id,
    String email,
    String username,
    /** False while the name is a made-up one; the phone app then asks for one. */
    boolean usernameChosen,
    boolean emailVerified,
    Instant createdAt
) {}
