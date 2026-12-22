package com.f1predict.auth.dto;

import jakarta.validation.constraints.*;

public record RegisterRequest(
    @NotBlank @Email String email,
    @NotBlank @Size(min = 3, max = 50) String username,
    @NotBlank @Size(min = 8) String password
) {
    /** BCrypt reads 72 bytes; refuse more instead of ignoring the rest. */
    @AssertTrue(message = "must be at most 72 bytes")
    public boolean isPasswordWithinLimit() {
        return password == null || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 72;
    }
}
