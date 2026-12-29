package dev.huelin.pitwallguru.f1data.dto.jolpica;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;

/** Jolpica driverstandings.json and constructorstandings.json (one StandingsList per season). */
@JsonIgnoreProperties(ignoreUnknown = true)
public record JolpicaStandingsDto(@JsonProperty("MRData") MrData mrData) {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record MrData(@JsonProperty("StandingsTable") Table standingsTable) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Table(@JsonProperty("StandingsLists") List<StandingsList> lists) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record StandingsList(
        @JsonProperty("round") String round,
        @JsonProperty("DriverStandings") List<DriverRow> drivers,
        @JsonProperty("ConstructorStandings") List<ConstructorRow> constructors) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record DriverRow(
        @JsonProperty("Driver") JolpicaDriverDto driver,
        @JsonProperty("Constructors") List<Constructor> constructors) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record ConstructorRow(@JsonProperty("Constructor") Constructor constructor) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Constructor(@JsonProperty("constructorId") String id, @JsonProperty("name") String name) {}

    /** The only standings list, or null when the season has none yet. */
    public StandingsList list() {
        if (mrData == null || mrData.standingsTable() == null || mrData.standingsTable().lists() == null
                || mrData.standingsTable().lists().isEmpty()) return null;
        return mrData.standingsTable().lists().get(0);
    }
}
