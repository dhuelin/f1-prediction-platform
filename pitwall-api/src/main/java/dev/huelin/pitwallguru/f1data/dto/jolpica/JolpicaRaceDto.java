package dev.huelin.pitwallguru.f1data.dto.jolpica;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

@JsonIgnoreProperties(ignoreUnknown = true)
public record JolpicaRaceDto(
    @JsonProperty("round") String round,
    @JsonProperty("raceName") String raceName,
    @JsonProperty("Circuit") Circuit circuit,
    @JsonProperty("date") String date,
    @JsonProperty("time") String time,
    @JsonProperty("Sprint") SprintInfo sprint,
    @JsonProperty("Qualifying") SprintInfo qualifying,
    @JsonProperty("SprintQualifying") SprintInfo sprintQualifying,
    @JsonProperty("SprintShootout") SprintInfo sprintShootout
) {
    /** Race without qualifying or sprint-shootout times, as older callers built it. */
    public JolpicaRaceDto(String round, String raceName, Circuit circuit,
                          String date, String time, SprintInfo sprint) {
        this(round, raceName, circuit, date, time, sprint, null, null, null);
    }

    /** A date and optional UTC time; used for every session of the weekend. */
    public record SprintInfo(
        @JsonProperty("date") String date,
        @JsonProperty("time") String time
    ) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Circuit(
        @JsonProperty("circuitName") String circuitName,
        @JsonProperty("Location") Location location
    ) {
        @JsonIgnoreProperties(ignoreUnknown = true)
        public record Location(
            @JsonProperty("locality") String locality,
            @JsonProperty("country") String country
        ) {
            public Location(String country) {
                this(null, country);
            }
        }
    }

    public boolean isSprintWeekend() { return sprint != null; }

    /** Sprint qualifying is called "SprintShootout" in 2023 data and "SprintQualifying" since 2024. */
    public SprintInfo sprintShootoutSession() {
        return sprintQualifying != null ? sprintQualifying : sprintShootout;
    }
}
