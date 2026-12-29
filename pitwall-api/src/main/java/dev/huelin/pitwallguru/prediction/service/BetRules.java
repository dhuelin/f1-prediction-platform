package dev.huelin.pitwallguru.prediction.service;

import dev.huelin.pitwallguru.prediction.dto.BonusBetRequest;
import dev.huelin.pitwallguru.prediction.model.BetType;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Checks and normalises a full set of bonus bets.
 *
 * FASTEST_LAP, SC_DEPLOYED and SC_COUNT allow one bet each; DNF_DSQ_DNS allows
 * one bet per driver, up to {@link #MAX_DNF_PICKS}. Values are stored in the
 * form the scoring engine compares: upper-case driver codes, "true"/"false",
 * and a plain number.
 */
final class BetRules {

    static final int MAX_DNF_PICKS = 10;
    static final int MAX_SC_COUNT = 10;
    private static final Pattern DRIVER_CODE = Pattern.compile("^[A-Z]{3}$");

    private BetRules() {}

    static List<BonusBetRequest> normalise(List<BonusBetRequest> bets) {
        Map<BetType, Integer> counts = new EnumMap<>(BetType.class);
        Set<String> dnfDrivers = new HashSet<>();
        List<BonusBetRequest> out = new ArrayList<>(bets.size());
        for (BonusBetRequest bet : bets) {
            String raw = bet.betValue().trim();
            String value = switch (bet.betType()) {
                case FASTEST_LAP, DNF_DSQ_DNS -> {
                    String code = raw.toUpperCase(Locale.ROOT);
                    if (!DRIVER_CODE.matcher(code).matches()) {
                        throw new InvalidBetException(label(bet.betType()) + ": pick a driver");
                    }
                    yield code;
                }
                case SC_DEPLOYED -> switch (raw.toLowerCase(Locale.ROOT)) {
                    case "true", "yes" -> "true";
                    case "false", "no" -> "false";
                    default -> throw new InvalidBetException(label(bet.betType()) + ": choose yes or no");
                };
                case SC_COUNT -> {
                    int n;
                    try {
                        n = Integer.parseInt(raw);
                    } catch (NumberFormatException e) {
                        n = -1;
                    }
                    if (n < 0 || n > MAX_SC_COUNT) {
                        throw new InvalidBetException(
                            label(bet.betType()) + ": choose a number from 0 to " + MAX_SC_COUNT);
                    }
                    yield Integer.toString(n);
                }
            };
            int count = counts.merge(bet.betType(), 1, Integer::sum);
            if (bet.betType() == BetType.DNF_DSQ_DNS) {
                if (!dnfDrivers.add(value)) {
                    throw new InvalidBetException(label(bet.betType()) + ": " + value + " is picked twice");
                }
                if (count > MAX_DNF_PICKS) {
                    throw new InvalidBetException(
                        label(bet.betType()) + ": pick at most " + MAX_DNF_PICKS + " drivers");
                }
            } else if (count > 1) {
                throw new InvalidBetException(label(bet.betType()) + ": only one bet allowed");
            }
            out.add(new BonusBetRequest(bet.betType(), bet.stake(), value));
        }
        return out;
    }

    static String label(BetType type) {
        return switch (type) {
            case FASTEST_LAP -> "Fastest lap";
            case DNF_DSQ_DNS -> "DNF / DSQ / DNS";
            case SC_DEPLOYED -> "Safety car";
            case SC_COUNT -> "Safety car count";
        };
    }
}
