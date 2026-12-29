package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.f1data.model.RaceResult.DriverStatus;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ResultStatusTest {

    @Test
    void lappedAndFinished_areClassified() {
        // Jolpica's 2025+ data says "Lapped" for drivers a lap down; they are classified finishers.
        assertThat(ResultStatus.ofStatus("Finished")).isEqualTo(DriverStatus.CLASSIFIED);
        assertThat(ResultStatus.ofStatus("Lapped")).isEqualTo(DriverStatus.CLASSIFIED);
        assertThat(ResultStatus.ofStatus("+1 Lap")).isEqualTo(DriverStatus.CLASSIFIED);
    }

    @Test
    void otherStatuses() {
        assertThat(ResultStatus.ofStatus("Disqualified")).isEqualTo(DriverStatus.DSQ);
        assertThat(ResultStatus.ofStatus("Did not start")).isEqualTo(DriverStatus.DNS);
        assertThat(ResultStatus.ofStatus("Withdrawn")).isEqualTo(DriverStatus.DNS);
        assertThat(ResultStatus.ofStatus("Retired")).isEqualTo(DriverStatus.DNF);
        assertThat(ResultStatus.ofStatus(null)).isEqualTo(DriverStatus.DNF);
    }

    @Test
    void position() {
        assertThat(ResultStatus.position("7")).isEqualTo(7);
        assertThat(ResultStatus.position("R")).isNull();
        assertThat(ResultStatus.position(null)).isNull();
    }

    @Test
    void positionText_isTheOfficialClassification() {
        // Retired after 90% of the distance: classified, with a numeric position.
        assertThat(ResultStatus.of(dto("17", "Retired"))).isEqualTo(DriverStatus.CLASSIFIED);
        assertThat(ResultStatus.of(dto("R", "Lapped"))).isEqualTo(DriverStatus.DNF);
        assertThat(ResultStatus.of(dto("W", "Did not start"))).isEqualTo(DriverStatus.DNS);
        assertThat(ResultStatus.of(dto("D", "Disqualified"))).isEqualTo(DriverStatus.DSQ);
        assertThat(ResultStatus.of(dto(null, "Lapped"))).isEqualTo(DriverStatus.CLASSIFIED);
    }

    private static dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaResultDto dto(String positionText, String status) {
        return new dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaResultDto(
            "1", new dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaResultDto.Driver("VER"), status, null, positionText);
    }
}
