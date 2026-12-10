package com.f1predict.league.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateLeagueRequest(
    @NotBlank @Size(min = 3, max = 100) String name,
    String visibility,  // "PUBLIC" or "PRIVATE", defaults to "PUBLIC"
    // Optional starting format from the create wizard (#179); null = defaults.
    @Min(1) @Max(20) Integer predictionDepth,
    Boolean bonusBets
) {
    /** Name and visibility only, with the default scoring format. */
    public CreateLeagueRequest(String name, String visibility) {
        this(name, visibility, null, null);
    }
}
