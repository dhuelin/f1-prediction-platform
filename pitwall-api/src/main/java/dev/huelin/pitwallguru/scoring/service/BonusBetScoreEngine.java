package dev.huelin.pitwallguru.scoring.service;

import dev.huelin.pitwallguru.scoring.dto.BetData;
import dev.huelin.pitwallguru.scoring.dto.RaceResultData;
import dev.huelin.pitwallguru.scoring.dto.ScoringConfigData;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

/**
 * Pure scoring engine for bonus bets.
 *
 * Win condition per bet type:
 *   FASTEST_LAP  — betValue driver set the fastest lap
 *   DNF_DSQ_DNS  — betValue driver appears in dnfDsqDnsDrivers
 *   SC_DEPLOYED  — betValue "true" if safetyCarsDeployed > 0, "false" otherwise
 *   SC_COUNT     — betValue matches exact number of safety cars deployed
 *
 * When the safety-car count is unknown (negative), SC_DEPLOYED and SC_COUNT
 * bets are void: no win, no loss, and their stake isn't used (#250).
 *
 * Win payout  = +floor(stake * multiplier)
 * Lose penalty = -stake
 *
 * One prediction (and its bets) is scored in every league the user is in, so
 * each league applies its own limits: a stake is capped at the league's
 * maxStakePerBet and, across the race's bets in submission order, at the points
 * the user had in that league before this race.
 */
@Component
public class BonusBetScoreEngine {

    public int scoreBets(List<BetData> bets, RaceResultData result, ScoringConfigData config) {
        return scoreBets(bets, result, config, Integer.MAX_VALUE);
    }

    /** @param availablePoints the user's points in this league before this race */
    public int scoreBets(List<BetData> bets, RaceResultData result, ScoringConfigData config,
                         int availablePoints) {
        if (bets == null || bets.isEmpty()) return 0;
        int total = 0;
        int remaining = Math.max(0, availablePoints);
        for (BetData bet : bets) {
            if (!isBetTypeEnabled(bet.betType(), config)) continue;
            // Unknown safety-car count: the bet is void, its stake neither won nor lost (#250).
            boolean safetyCarBet = "SC_DEPLOYED".equals(bet.betType()) || "SC_COUNT".equals(bet.betType());
            if (safetyCarBet && result.safetyCarsDeployed() < 0) continue;
            int stake = Math.max(0, bet.stake());
            if (config.maxStakePerBet() != null) stake = Math.min(stake, config.maxStakePerBet());
            stake = Math.min(stake, remaining);
            if (stake == 0) continue;
            remaining -= stake;
            boolean won = evaluate(bet, result);
            if (won) {
                total += (int) config.betMultiplier()
                    .multiply(BigDecimal.valueOf(stake))
                    .setScale(0, RoundingMode.FLOOR)
                    .intValue();
            } else {
                total -= stake;
            }
        }
        return total;
    }

    private boolean evaluate(BetData bet, RaceResultData result) {
        return switch (bet.betType()) {
            case "FASTEST_LAP" -> bet.betValue() != null && bet.betValue().equalsIgnoreCase(result.fastestLapDriver());
            case "DNF_DSQ_DNS" -> result.dnfDsqDnsDrivers() != null
                && result.dnfDsqDnsDrivers().contains(bet.betValue());
            case "SC_DEPLOYED" -> {
                boolean scHappened = result.safetyCarsDeployed() > 0;
                // Older clients sent YES/NO; the API now stores true/false.
                String v = bet.betValue() == null ? "" : bet.betValue().trim();
                yield ("true".equalsIgnoreCase(v) || "yes".equalsIgnoreCase(v)) == scHappened;
            }
            case "SC_COUNT" -> {
                try {
                    yield Integer.parseInt(bet.betValue()) == result.safetyCarsDeployed();
                } catch (NumberFormatException e) {
                    yield false;
                }
            }
            default -> false;
        };
    }

    private boolean isBetTypeEnabled(String betType, ScoringConfigData config) {
        return switch (betType) {
            case "FASTEST_LAP" -> config.fastestLapEnabled();
            case "DNF_DSQ_DNS" -> config.dnfDsqDnsEnabled();
            case "SC_DEPLOYED" -> config.scDeployedEnabled();
            case "SC_COUNT"    -> config.scCountEnabled();
            default -> false;
        };
    }
}
