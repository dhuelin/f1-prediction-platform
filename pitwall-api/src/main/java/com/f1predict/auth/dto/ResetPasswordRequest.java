package com.f1predict.auth.dto;

import jakarta.validation.constraints.*;

public record ResetPasswordRequest(
    @NotBlank String token,
    @NotBlank @Size(min = 8) String newPassword
) {
    /** BCrypt reads 72 bytes; refuse more instead of ignoring the rest. */
    @AssertTrue(message = "must be at most 72 bytes")
    public boolean isPasswordWithinLimit() {
        return newPassword == null || newPassword.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 72;
    }
}
