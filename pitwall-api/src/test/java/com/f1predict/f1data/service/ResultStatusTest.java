package com.f1predict.f1data.service;

import com.f1predict.f1data.model.RaceResult.DriverStatus;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ResultStatusTest {

    @Test
    void lappedAndFinished_areClassified() {
        // Jolpica's 2025+ data says "Lapped" for drivers a lap down; they are classified finishers.
        assertThat(ResultStatus.of("Finished")).isEqualTo(DriverStatus.CLASSIFIED);
        assertThat(ResultStatus.of("Lapped")).isEqualTo(DriverStatus.CLASSIFIED);
        assertThat(ResultStatus.of("+1 Lap")).isEqualTo(DriverStatus.CLASSIFIED);
    }

    @Test
    void otherStatuses() {
        assertThat(ResultStatus.of("Disqualified")).isEqualTo(DriverStatus.DSQ);
        assertThat(ResultStatus.of("Did not start")).isEqualTo(DriverStatus.DNS);
        assertThat(ResultStatus.of("Withdrawn")).isEqualTo(DriverStatus.DNS);
        assertThat(ResultStatus.of("Retired")).isEqualTo(DriverStatus.DNF);
        assertThat(ResultStatus.of(null)).isEqualTo(DriverStatus.DNF);
    }

    @Test
    void position() {
        assertThat(ResultStatus.position("7")).isEqualTo(7);
        assertThat(ResultStatus.position("R")).isNull();
        assertThat(ResultStatus.position(null)).isNull();
    }
}
