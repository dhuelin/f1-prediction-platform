package com.f1predict.f1data.service;

import com.f1predict.f1data.model.RaceResult;
import com.f1predict.f1data.model.Session;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class DriverStandingsTest {

    private static RaceResult result(Session.SessionType type, String code, Integer pos, RaceResult.DriverStatus status) {
        RaceResult r = new RaceResult();
        r.setSessionType(type);
        r.setDriverCode(code);
        r.setFinishPosition(pos);
        r.setStatus(status);
        return r;
    }

    @Test
    void addsRaceAndSprintPointsAndBreaksTiesOnWins() {
        var C = RaceResult.DriverStatus.CLASSIFIED;
        List<DriverStandings.Row> rows = DriverStandings.compute(List.of(
            result(Session.SessionType.RACE, "VER", 1, C),       // 25, 1 win
            result(Session.SessionType.RACE, "NOR", 2, C),       // 18
            result(Session.SessionType.SPRINT, "NOR", 1, C),     // +8 = 26
            result(Session.SessionType.RACE, "LEC", 1, C),       // 25, 1 win
            result(Session.SessionType.RACE, "HAM", null, RaceResult.DriverStatus.DNF),
            result(Session.SessionType.QUALIFYING, "HAM", 1, C)  // no points
        ));
        assertThat(rows).extracting(DriverStandings.Row::driverCode)
            .containsExactly("NOR", "LEC", "VER", "HAM");
        assertThat(rows.get(0).points()).isEqualTo(26);
        assertThat(rows.get(3).points()).isZero();
        assertThat(rows).extracting(DriverStandings.Row::position).containsExactly(1, 2, 3, 4);
    }
}
