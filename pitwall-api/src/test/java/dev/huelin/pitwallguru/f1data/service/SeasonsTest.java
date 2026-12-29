package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.f1data.model.Driver;
import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.repository.DriverRepository;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** The change from one season to the next (#367, #368). */
class SeasonsTest {

    private final RaceRepository races = mock(RaceRepository.class);
    private final DriverRepository drivers = mock(DriverRepository.class);

    private Seasons at(String now) {
        return new Seasons(races, drivers, Clock.fixed(Instant.parse(now), ZoneOffset.UTC));
    }

    private void race(int season, int round, String start) {
        Race r = new Race();
        r.setId(season + "-0" + round);
        r.setSeason(season);
        r.setRound(round);
        r.setRaceDate(Instant.parse(start));
        when(races.findBySeason(season)).thenReturn(List.of(r));
    }

    private static List<Driver> grid(int season, int size) {
        return IntStream.range(0, size).mapToObj(i -> {
            Driver d = new Driver();
            d.setCode("D" + i);
            d.setSeason(season);
            return d;
        }).toList();
    }

    @Test
    void nextSeasonTakesOverAWeekAfterTheFinale() {
        race(2026, 1, "2026-12-06T13:00:00Z");
        race(2027, 1, "2027-03-14T15:00:00Z");

        assertThat(at("2026-12-10T12:00:00Z").current()).isEqualTo(2026);
        assertThat(at("2026-12-26T12:00:00Z").current()).isEqualTo(2027);
        assertThat(at("2026-12-07T12:00:00Z").nextRace()).get().extracting(Race::getId).isEqualTo("2027-01");
        assertThat(at("2027-01-01T00:00:00Z").nextRace()).get().extracting(Race::getId).isEqualTo("2027-01");
    }

    @Test
    void thisSeasonStaysWhileTheNextIsUnknown() {
        race(2026, 1, "2026-12-06T13:00:00Z");

        assertThat(at("2026-12-26T12:00:00Z").current()).isEqualTo(2026);
        assertThat(at("2026-12-26T12:00:00Z").nextRace()).isEmpty();
    }

    @Test
    void lastSeasonsDriversFillUpAnIncompleteLineup() {
        when(drivers.findBySeason(2026)).thenReturn(grid(2026, 22));
        assertThat(at("2027-01-01T00:00:00Z").lineup(2027)).hasSize(22);

        List<Driver> partial = grid(2027, 3);
        when(drivers.findBySeason(2027)).thenReturn(partial);
        assertThat(at("2027-03-01T00:00:00Z").lineup(2027)).hasSize(25);

        List<Driver> full = grid(2027, 22);
        when(drivers.findBySeason(2027)).thenReturn(full);
        assertThat(at("2027-03-01T00:00:00Z").lineup(2027)).hasSize(22);
    }
}
