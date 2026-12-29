package dev.huelin.pitwallguru.prediction.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

/** Champion first, then second and third, for drivers (by code) and constructors (by name). */
public record SeasonPicksRequest(
    @NotNull @Size(min = 3, max = 3) List<@NotNull @Pattern(regexp = "^[A-Z]{3}$") String> drivers,
    @NotNull @Size(min = 3, max = 3) List<@NotBlank @Size(max = 100) String> constructors
) {}
