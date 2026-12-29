package dev.huelin.pitwallguru.common.events;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;

public record RaceResultFinalEvent(
    String raceId,
    SessionCompleteEvent.SessionType sessionType,
    List<DriverResult> results,
    @JsonProperty("isPartialDistance") boolean isPartialDistance,
    String fastestLapDriver,
    /** Safety cars deployed; {@link #SAFETY_CARS_UNKNOWN} when it couldn't be read. */
    int safetyCarsDeployed
) {
    /** Safety-car bets are void (stake kept) when the count is unknown (#250). */
    public static final int SAFETY_CARS_UNKNOWN = -1;

    public record DriverResult(
        String driverCode,
        int finishPosition,
        DriverStatus status
    ) {}

    public enum DriverStatus { CLASSIFIED, DNF, DSQ, DNS }
}
