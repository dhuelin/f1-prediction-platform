package dev.huelin.pitwallguru.auth.dto;

public record AuthResponse(
    String accessToken,
    String refreshToken,
    long expiresIn
) {}
