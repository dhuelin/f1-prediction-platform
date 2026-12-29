package dev.huelin.pitwallguru.f1data;

import dev.huelin.pitwallguru.f1data.client.SafetyCars;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1RaceControlDto;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class SafetyCarsTest {

    private static OpenF1RaceControlDto msg(String category, String message) {
        return new OpenF1RaceControlDto(category, null, message, "2023-03-19T17:40:00Z");
    }

    @Test
    void countsDeploymentsTheWayOpenF1SendsThem() {
        // As in OpenF1's 2023 Saudi Arabian GP: category SafetyCar, no flag.
        List<OpenF1RaceControlDto> messages = List.of(
            msg("Flag", "GREEN LIGHT - PIT EXIT OPEN"),
            msg("SafetyCar", "SAFETY CAR DEPLOYED"),
            msg("SafetyCar", "SAFETY CAR IN THIS LAP"),
            msg("SafetyCar", "VIRTUAL SAFETY CAR DEPLOYED"),
            msg("SafetyCar", "VIRTUAL SAFETY CAR ENDING"),
            msg("SafetyCar", "SAFETY CAR DEPLOYED"));

        assertThat(SafetyCars.count(messages)).isEqualTo(2);
        assertThat(SafetyCars.virtualCount(messages)).isEqualTo(1);
    }
}
