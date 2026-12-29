package dev.huelin.pitwallguru.prediction.controller;

import dev.huelin.pitwallguru.prediction.dto.SeasonPicksRequest;
import dev.huelin.pitwallguru.prediction.dto.SeasonPicksResponse;
import dev.huelin.pitwallguru.prediction.service.SeasonPredictionService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * Season-long championship picks (#216): top 3 drivers and constructors, open
 * until the opener's first qualifying, scored after the last race.
 */
@RestController
@RequestMapping("/predictions/season")
@Validated
public class SeasonPredictionController {

    private final SeasonPredictionService service;

    public SeasonPredictionController(SeasonPredictionService service) {
        this.service = service;
    }

    /** The season picks are about now: this year's until its last race, then next year's. */
    @GetMapping("/current")
    public SeasonPicksResponse current(@RequestHeader("X-User-Id") UUID userId) {
        return service.get(userId, service.currentSeason());
    }

    @GetMapping("/{season}")
    public SeasonPicksResponse get(@PathVariable @Min(2020) @Max(2100) int season,
                                   @RequestHeader("X-User-Id") UUID userId) {
        return service.get(userId, season);
    }

    @PutMapping("/{season}")
    public SeasonPicksResponse save(@PathVariable @Min(2020) @Max(2100) int season,
                                    @RequestHeader("X-User-Id") UUID userId,
                                    @Valid @RequestBody SeasonPicksRequest request) {
        return service.save(userId, season, request);
    }
}
