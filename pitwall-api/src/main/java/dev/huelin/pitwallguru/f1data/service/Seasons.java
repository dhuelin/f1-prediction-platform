package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.f1data.model.Driver;
import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.repository.DriverRepository;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Stream;

/** What the apps show around the change of season. */
@Component
public class Seasons {

    /** The finale's results stay on screen this long before the next season takes over. */
    private static final Duration AFTER_FINALE = Duration.ofDays(7);
    /** Fewer drivers than this is an entry list that is still being published. */
    private static final int FULL_GRID = 22;

    private final RaceRepository raceRepository;
    private final DriverRepository driverRepository;
    private final Clock clock;

    public Seasons(RaceRepository raceRepository, DriverRepository driverRepository, Clock clock) {
        this.raceRepository = raceRepository;
        this.driverRepository = driverRepository;
        this.clock = clock;
    }

    /** This year, or the next one once this year's races are over and next year's are known. */
    public int current() {
        int year = LocalDate.now(clock).getYear();
        Instant finaleOver = clock.instant().minus(AFTER_FINALE);
        boolean racesLeft = raceRepository.findBySeason(year).stream()
            .anyMatch(r -> r.getRaceDate() == null || r.getRaceDate().isAfter(finaleOver));
        return racesLeft || raceRepository.findBySeason(year + 1).isEmpty() ? year : year + 1;
    }

    /** The next race to start, this season or the next. */
    public Optional<Race> nextRace() {
        int year = LocalDate.now(clock).getYear();
        Instant now = clock.instant();
        return Stream.of(year, year + 1)
            .flatMap(season -> raceRepository.findBySeason(season).stream()
                .filter(r -> r.getRaceDate() == null || r.getRaceDate().isAfter(now))
                .min(Comparator.comparing(r -> Objects.requireNonNullElse(r.getRaceDate(), Instant.MAX))).stream())
            .findFirst();
    }

    /**
     * The drivers to choose from in a season. The feed lists them only once the
     * season has started, so last season's fill up an incomplete list (#368).
     * The table holds a driver once, with their latest season.
     */
    public List<Driver> lineup(int season) {
        List<Driver> drivers = new ArrayList<>(driverRepository.findBySeason(season));
        if (drivers.size() < FULL_GRID) drivers.addAll(driverRepository.findBySeason(season - 1));
        return drivers;
    }
}
