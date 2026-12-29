package dev.huelin.pitwallguru.prediction.controller;

import dev.huelin.pitwallguru.analytics.usage.Metric;
import dev.huelin.pitwallguru.prediction.dto.BonusBetRequest;
import dev.huelin.pitwallguru.prediction.dto.BonusBetResponse;
import dev.huelin.pitwallguru.prediction.dto.MyPrediction;
import dev.huelin.pitwallguru.prediction.dto.PredictionResponse;
import dev.huelin.pitwallguru.prediction.dto.ReplaceBetsRequest;
import dev.huelin.pitwallguru.prediction.dto.SubmitPredictionRequest;
import dev.huelin.pitwallguru.prediction.service.PredictionService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/predictions")
@Validated
public class PredictionController {

    private final PredictionService predictionService;

    public PredictionController(PredictionService predictionService) {
        this.predictionService = predictionService;
    }

    @PostMapping("/{raceId}")
    @ResponseStatus(HttpStatus.CREATED)
    public PredictionResponse submit(
            @PathVariable @Pattern(regexp = "^[A-Z0-9_-]{3,20}$") String raceId,
            @RequestHeader("X-User-Id") UUID userId,
            @Valid @RequestBody SubmitPredictionRequest request) {
        return predictionService.submitPrediction(userId, raceId, request);
    }

    @PutMapping("/{raceId}")
    public PredictionResponse update(
            @PathVariable @Pattern(regexp = "^[A-Z0-9_-]{3,20}$") String raceId,
            @RequestHeader("X-User-Id") UUID userId,
            @Valid @RequestBody SubmitPredictionRequest request) {
        return predictionService.updatePrediction(userId, raceId, request);
    }

    /** All of the user's predictions of a season in one request, for History and Profile (#410). */
    @GetMapping("/mine")
    public List<MyPrediction> mine(@RequestHeader("X-User-Id") UUID userId, @RequestParam int season) {
        return predictionService.predictionsOfSeason(userId, season);
    }

    // #160 — Retrieve current user's prediction for a race (pre-populates UI before deadline)
    @GetMapping("/{raceId}")
    public ResponseEntity<PredictionResponse> get(
            @PathVariable @Pattern(regexp = "^[A-Z0-9_-]{3,20}$") String raceId,
            @RequestHeader("X-User-Id") UUID userId,
            @RequestParam(defaultValue = "RACE") @Pattern(regexp = "RACE|SPRINT") String sessionType) {
        return predictionService.getPrediction(userId, raceId, sessionType)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    // #160 — Retrieve existing bonus bets for a race
    @GetMapping("/{raceId}/bets")
    public List<BonusBetResponse> getBets(
            @PathVariable @Pattern(regexp = "^[A-Z0-9_-]{3,20}$") String raceId,
            @RequestHeader("X-User-Id") UUID userId,
            @RequestParam(defaultValue = "RACE") @Pattern(regexp = "RACE|SPRINT") String sessionType) {
        return predictionService.getBets(userId, raceId, sessionType);
    }

    @PostMapping("/{raceId}/bets")
    @ResponseStatus(HttpStatus.CREATED)
    public BonusBetResponse submitBet(
            @PathVariable @Pattern(regexp = "^[A-Z0-9_-]{3,20}$") String raceId,
            @RequestHeader("X-User-Id") UUID userId,
            @RequestParam(defaultValue = "RACE") @Pattern(regexp = "RACE|SPRINT") String sessionType,
            @RequestParam(required = false) UUID leagueId,
            @Valid @RequestBody BonusBetRequest request) {
        return predictionService.submitBet(userId, raceId, sessionType, leagueId, request);
    }

    /** Replaces all of the user's bets for this race at once (#180). */
    @PutMapping("/{raceId}/bets")
    public List<BonusBetResponse> replaceBets(
            @PathVariable @Pattern(regexp = "^[A-Z0-9_-]{3,20}$") String raceId,
            @RequestHeader("X-User-Id") UUID userId,
            @RequestParam(defaultValue = "RACE") @Pattern(regexp = "RACE|SPRINT") String sessionType,
            @Valid @RequestBody ReplaceBetsRequest request,
            HttpServletRequest http) {
        // The apps send this with every save of the picks, mostly with no bets.
        if (request.bets().isEmpty()) http.setAttribute(Metric.NOT_A_USE, true);
        return predictionService.replaceBets(userId, raceId, sessionType, request.bets());
    }
}
