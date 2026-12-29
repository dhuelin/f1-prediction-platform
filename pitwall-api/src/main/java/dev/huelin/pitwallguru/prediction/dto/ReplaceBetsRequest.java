package dev.huelin.pitwallguru.prediction.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/** PUT /predictions/{raceId}/bets: the complete set of bets; anything not listed is removed. */
public record ReplaceBetsRequest(
    @NotNull @Size(max = 13) List<@Valid @NotNull BonusBetRequest> bets
) {}
