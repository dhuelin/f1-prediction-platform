package dev.huelin.pitwallguru.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Same username rules as registration, plus no leading/trailing whitespace. */
public record UpdateProfileRequest(
    @NotBlank
    @Size(min = 3, max = 50)
    @Pattern(regexp = "^\\S(.*\\S)?$", message = "must not start or end with a space")
    String username
) {}
