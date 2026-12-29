package dev.huelin.pitwallguru.scoring.service;

import java.util.List;
import java.util.Locale;

/**
 * Points for one top-3 pick list (#216): the full value for each pick in its exact
 * place, half (rounded down) for a pick that made the top 3 in another place.
 * Constructor names are compared without case or surrounding spaces.
 */
public final class SeasonPicksScoring {

    private SeasonPicksScoring() {}

    public static int score(List<String> picked, List<String> finalOrder, int pointsPerPick) {
        List<String> top = finalOrder.stream().limit(3).map(SeasonPicksScoring::key).toList();
        int total = 0;
        for (int i = 0; i < picked.size() && i < 3; i++) {
            String pick = key(picked.get(i));
            if (i < top.size() && top.get(i).equals(pick)) total += pointsPerPick;
            else if (top.contains(pick)) total += pointsPerPick / 2;
        }
        return total;
    }

    private static String key(String s) {
        return s == null ? "" : s.trim().toLowerCase(Locale.ROOT);
    }
}
