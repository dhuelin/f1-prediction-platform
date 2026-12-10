package com.f1predict.f1data.service;

import com.f1predict.f1data.model.RaceResult;

/** Maps Jolpica's free-text finishing status to the app's four statuses. */
public final class ResultStatus {

    private ResultStatus() {}

    /**
     * "Finished", "Lapped" and the older "+1 Lap" style are classified finishes;
     * everything else (Retired, Accident, Engine, ...) did not finish.
     */
    public static RaceResult.DriverStatus of(String status) {
        if (status == null) return RaceResult.DriverStatus.DNF;
        String s = status.trim().toUpperCase();
        if (s.equals("FINISHED") || s.equals("LAPPED") || s.startsWith("+")) {
            return RaceResult.DriverStatus.CLASSIFIED;
        }
        return switch (s) {
            case "DISQUALIFIED" -> RaceResult.DriverStatus.DSQ;
            case "WITHDRAWN", "DID NOT START" -> RaceResult.DriverStatus.DNS;
            default -> RaceResult.DriverStatus.DNF;
        };
    }

    public static Integer position(String position) {
        if (position == null) return null;
        try { return Integer.parseInt(position); } catch (NumberFormatException e) { return null; }
    }
}
