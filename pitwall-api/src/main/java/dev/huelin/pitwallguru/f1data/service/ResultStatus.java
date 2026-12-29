package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaResultDto;
import dev.huelin.pitwallguru.f1data.model.RaceResult;

/** Maps Jolpica's finishing data to the app's four statuses. */
public final class ResultStatus {

    private ResultStatus() {}

    /**
     * The official classification is Jolpica's positionText: a number means
     * classified, which includes a driver who retired after 90% of the distance.
     * Otherwise R (retired) and N (not classified) did not finish, D and E were
     * disqualified or excluded, W (withdrawn, did not start) and F (failed to
     * qualify) did not start. Without positionText, the free-text status decides.
     */
    public static RaceResult.DriverStatus of(JolpicaResultDto dto) {
        String text = dto.positionText();
        if (text == null || text.isBlank()) return ofStatus(dto.status());
        if (text.chars().allMatch(Character::isDigit)) return RaceResult.DriverStatus.CLASSIFIED;
        return switch (text.trim().toUpperCase()) {
            case "D", "E" -> RaceResult.DriverStatus.DSQ;
            case "W", "F" -> RaceResult.DriverStatus.DNS;
            default -> RaceResult.DriverStatus.DNF;
        };
    }

    /**
     * Free-text status: "Finished", "Lapped" and the older "+1 Lap" style are
     * classified finishes; everything else (Retired, Accident, Engine, ...) did not finish.
     */
    public static RaceResult.DriverStatus ofStatus(String status) {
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
