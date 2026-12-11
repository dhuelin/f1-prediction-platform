package com.f1predict.f1data.service;

import com.f1predict.f1data.model.RaceResult;
import com.f1predict.f1data.model.Session;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Drivers' championship order computed from the stored results, with the
 * current points tables (race top 10, sprint top 8, no fastest-lap point).
 * It is a starting point for a prediction, not the official table: it ignores
 * penalties applied outside the results and half points for shortened races.
 */
public final class DriverStandings {

    private static final int[] RACE_POINTS = {25, 18, 15, 12, 10, 8, 6, 4, 2, 1};
    private static final int[] SPRINT_POINTS = {8, 7, 6, 5, 4, 3, 2, 1};

    public record Row(int position, String driverCode, int points, int wins) {}

    private DriverStandings() {}

    public static List<Row> compute(List<RaceResult> results) {
        Map<String, int[]> totals = new HashMap<>(); // code -> {points, wins}
        for (RaceResult r : results) {
            String code = r.getDriverCode();
            if (code == null) continue;
            int[] t = totals.computeIfAbsent(code, c -> new int[2]);
            Integer pos = r.getFinishPosition();
            if (pos == null || pos < 1 || r.getStatus() != RaceResult.DriverStatus.CLASSIFIED) continue;
            int[] table = r.getSessionType() == Session.SessionType.SPRINT ? SPRINT_POINTS
                : r.getSessionType() == Session.SessionType.RACE ? RACE_POINTS : null;
            if (table == null) continue;
            if (pos <= table.length) t[0] += table[pos - 1];
            if (pos == 1 && r.getSessionType() == Session.SessionType.RACE) t[1]++;
        }
        List<Map.Entry<String, int[]>> sorted = new ArrayList<>(totals.entrySet());
        sorted.sort(Comparator.<Map.Entry<String, int[]>>comparingInt(e -> -e.getValue()[0])
            .thenComparingInt(e -> -e.getValue()[1])
            .thenComparing(Map.Entry::getKey));
        List<Row> rows = new ArrayList<>(sorted.size());
        for (int i = 0; i < sorted.size(); i++) {
            Map.Entry<String, int[]> e = sorted.get(i);
            rows.add(new Row(i + 1, e.getKey(), e.getValue()[0], e.getValue()[1]));
        }
        return rows;
    }
}
