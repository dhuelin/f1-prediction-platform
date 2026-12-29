package dev.huelin.pitwallguru.f1data.dto.jolpica;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
public record JolpicaDriverDto(
    @JsonProperty("code") String code,
    @JsonProperty("permanentNumber") String permanentNumber,
    @JsonProperty("givenName") String givenName,
    @JsonProperty("familyName") String familyName,
    @JsonProperty("nationality") String nationality
) {
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Response(@JsonProperty("MRData") MrData mrData) {
        @JsonIgnoreProperties(ignoreUnknown = true)
        public record MrData(@JsonProperty("DriverTable") DriverTable driverTable) {
            @JsonIgnoreProperties(ignoreUnknown = true)
            public record DriverTable(@JsonProperty("Drivers") List<JolpicaDriverDto> drivers) {}
        }
    }
}
