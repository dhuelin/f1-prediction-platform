package dev.huelin.pitwallguru.f1data.client;

import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1RaceControlDto;

import java.util.List;

/**
 * Counting safety cars in OpenF1 race-control messages, the same way live and
 * at the end of a session (#250). OpenF1 sends them with category "SafetyCar",
 * no flag, and messages such as "SAFETY CAR DEPLOYED" or
 * "VIRTUAL SAFETY CAR DEPLOYED".
 */
public final class SafetyCars {

    private SafetyCars() {}

    /** Full safety-car deployments (not virtual). */
    public static int count(List<OpenF1RaceControlDto> messages) {
        return (int) messages.stream().filter(m -> deployed(m, "SAFETY CAR DEPLOYED")).count();
    }

    /** Virtual safety-car deployments. */
    public static int virtualCount(List<OpenF1RaceControlDto> messages) {
        return (int) messages.stream().filter(m -> deployed(m, "VIRTUAL SAFETY CAR DEPLOYED")).count();
    }

    private static boolean deployed(OpenF1RaceControlDto m, String text) {
        if (m == null || m.message() == null) return false;
        if (m.category() != null && !"SafetyCar".equalsIgnoreCase(m.category())) return false;
        return m.message().trim().toUpperCase().startsWith(text);
    }
}
