package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.f1data.model.RaceResult;
import dev.huelin.pitwallguru.f1data.model.Session;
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

    @Test
    void constructorsAddUpTheirDriversPoints() {
        List<DriverStandings.Row> drivers = List.of(
            new DriverStandings.Row(1, "VER", 300, 9),
            new DriverStandings.Row(2, "NOR", 280, 6),
            new DriverStandings.Row(3, "PIA", 250, 4),
            new DriverStandings.Row(4, "LEC", 240, 3),
            new DriverStandings.Row(5, "PER", 10, 0),
            new DriverStandings.Row(6, "XXX", 5, 0));   // not in the driver list: left out
        List<DriverStandings.ConstructorRow> rows = DriverStandings.constructors(drivers, java.util.Map.of(
            "VER", "Red Bull", "PER", "Red Bull", "NOR", "McLaren", "PIA", "McLaren", "LEC", "Ferrari"));
        assertThat(rows).extracting(DriverStandings.ConstructorRow::constructor)
            .containsExactly("McLaren", "Red Bull", "Ferrari");
        assertThat(rows.get(0).points()).isEqualTo(530);
        assertThat(rows.get(1).wins()).isEqualTo(9);
    }
}
