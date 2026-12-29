package dev.huelin.pitwallguru.auth.dto;

import jakarta.validation.constraints.NotBlank;

public record OAuthCallbackRequest(@NotBlank String idToken) {}
