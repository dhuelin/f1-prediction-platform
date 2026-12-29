package dev.huelin.pitwallguru.f1data.dto.jolpica;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;

/** Response of the results, sprint and qualifying endpoints; only one list is set per call. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record JolpicaResultResponseDto(@JsonProperty("MRData") MrData mrData) {
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record MrData(@JsonProperty("RaceTable") RaceTable raceTable) {
        @JsonIgnoreProperties(ignoreUnknown = true)
        public record RaceTable(@JsonProperty("Races") List<RaceWithResults> races) {
            @JsonIgnoreProperties(ignoreUnknown = true)
            public record RaceWithResults(
                @JsonProperty("Results") List<JolpicaResultDto> results,
                @JsonProperty("SprintResults") List<JolpicaResultDto> sprintResults,
                @JsonProperty("QualifyingResults") List<JolpicaResultDto> qualifyingResults
            ) {
                public RaceWithResults(List<JolpicaResultDto> results) {
                    this(results, null, null);
                }
            }
        }
    }
}
