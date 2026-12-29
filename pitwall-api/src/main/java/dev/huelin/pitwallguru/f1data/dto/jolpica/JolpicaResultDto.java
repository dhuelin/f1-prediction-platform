package dev.huelin.pitwallguru.f1data.dto.jolpica;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

@JsonIgnoreProperties(ignoreUnknown = true)
public record JolpicaResultDto(
    @JsonProperty("position") String position,
    @JsonProperty("Driver") Driver driver,
    @JsonProperty("status") String status,
    @JsonProperty("FastestLap") FastestLap fastestLap,
    /** A number for a classified finisher; otherwise R, D, E, W, F or N (see ResultStatus). */
    @JsonProperty("positionText") String positionText
) {
    public JolpicaResultDto(String position, Driver driver, String status, FastestLap fastestLap) {
        this(position, driver, status, fastestLap, null);
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Driver(@JsonProperty("code") String code) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record FastestLap(@JsonProperty("rank") String rank) {}

    public boolean isFastestLap() {
        return fastestLap != null && "1".equals(fastestLap.rank());
    }
}
