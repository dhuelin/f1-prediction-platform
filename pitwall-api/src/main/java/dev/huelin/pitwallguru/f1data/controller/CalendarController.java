package dev.huelin.pitwallguru.f1data.controller;

import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import dev.huelin.pitwallguru.f1data.service.Seasons;
import dev.huelin.pitwallguru.f1data.service.SprintLocks;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;

@RestController
@RequestMapping("/f1/calendar")
public class CalendarController {

    private final RaceRepository raceRepository;
    private final Clock clock;
    private final SprintLocks sprintLocks;
    private final Seasons seasons;

    public CalendarController(RaceRepository raceRepository, Clock clock, SprintLocks sprintLocks,
                              Seasons seasons) {
        this.seasons = seasons;
        this.sprintLocks = sprintLocks;
        this.raceRepository = raceRepository;
        this.clock = clock;
    }

    record RaceResponse(
        String id,
        String name,
        String circuitName,
        String country,
        String city,
        String raceDateTime,
        String qualifyingDateTime,
        int round,
        int season,
        String status,
        boolean sprintWeekend,
        /** When sprint predictions lock; null unless sprintWeekend. */
        String sprintLockDateTime,
        /** Start of the sprint; null unless sprintWeekend. */
        String sprintDateTime
    ) {}

    record CalendarResponse(int season, List<RaceResponse> races) {}

    private static String computeStatus(Race race, Instant now) {
        if (race.getRaceDate() == null) return "upcoming";
        if (race.getQualifyingDeadline() != null && race.getQualifyingDeadline().isAfter(now)) {
            return "upcoming";
        }
        if (race.getRaceDate().isAfter(now)) {
            return "upcoming";
        }
        if (race.getRaceDate().plusSeconds(4 * 3600).isBefore(now)) {
            return "finished";
        }
        return "live";
    }

    private RaceResponse toResponse(Race race, Instant now) {
        Instant sprintLock = sprintLocks.lockOf(race);
        Instant sprintStart = sprintLocks.startOf(race);
        return new RaceResponse(
            race.getId(),
            race.getRaceName(),
            race.getCircuitName(),
            race.getCountry(),
            race.getCity(),
            race.getRaceDate() != null ? race.getRaceDate().toString() : null,
            race.getQualifyingDeadline() != null ? race.getQualifyingDeadline().toString() : null,
            race.getRound(),
            race.getSeason(),
            computeStatus(race, now),
            race.isSprintWeekend(),
            sprintLock != null ? sprintLock.toString() : null,
            sprintStart != null ? sprintStart.toString() : null
        );
    }

    /** GET /f1/calendar/current */
    @GetMapping("/current")
    public CalendarResponse getCurrentCalendar() {
        Instant now = clock.instant();
        int season = seasons.current();
        List<RaceResponse> races = raceRepository.findBySeason(season).stream()
            .sorted(Comparator.comparingInt(Race::getRound))
            .map(race -> toResponse(race, now))
            .toList();
        return new CalendarResponse(season, races);
    }

    /** GET /f1/calendar/{season} — fetch a specific season */
    @GetMapping("/{season}")
    public CalendarResponse getCalendarBySeason(@PathVariable int season) {
        Instant now = clock.instant();
        List<RaceResponse> races = raceRepository.findBySeason(season).stream()
            .sorted(Comparator.comparingInt(Race::getRound))
            .map(race -> toResponse(race, now))
            .toList();
        return new CalendarResponse(season, races);
    }
}
