package dev.huelin.pitwallguru.league.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateLeagueRequest(
    @NotBlank @Size(min = 3, max = 100) String name,
    String visibility,  // "PUBLIC" or "PRIVATE", defaults to "PUBLIC"
    // Optional starting format from the create wizard (#179); null = defaults.
    @Min(1) @Max(20) Integer predictionDepth,
    Boolean bonusBets,
    // Rule set (#291): CLASSIC, CASUAL, EXPERT or HIGH_STAKES. When set, it
    // decides every rule and predictionDepth/bonusBets are ignored.
    String rules
) {
    /** Name and visibility only, with the default scoring format. */
    public CreateLeagueRequest(String name, String visibility) {
        this(name, visibility, null, null, null);
    }

    /** The wizard format before rule sets (older app builds). */
    public CreateLeagueRequest(String name, String visibility, Integer predictionDepth, Boolean bonusBets) {
        this(name, visibility, predictionDepth, bonusBets, null);
    }
}
