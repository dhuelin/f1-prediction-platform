package dev.huelin.pitwallguru.f1data.controller;

import dev.huelin.pitwallguru.f1data.repository.RaceResultRepository;
import dev.huelin.pitwallguru.f1data.service.DriverStandings;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/f1/standings")
public class StandingsController {

    public record StandingsResponse(int season, List<DriverStandings.Row> drivers) {}

    private final RaceResultRepository raceResultRepository;
    private final Clock clock;

    public StandingsController(RaceResultRepository raceResultRepository, Clock clock) {
        this.raceResultRepository = raceResultRepository;
        this.clock = clock;
    }

    /**
     * GET /f1/standings/drivers[?season=2027] — drivers' order from stored results.
     * Without a season it uses this year, or last year before the first result is in,
     * so "start from championship order" also works before the opener.
     */
    @GetMapping("/drivers")
    @Transactional(readOnly = true)
    public StandingsResponse drivers(@RequestParam(required = false) Integer season) {
        int year = season != null ? season : LocalDate.now(clock).getYear();
        List<DriverStandings.Row> rows = DriverStandings.compute(raceResultRepository.findByRace_Season(year));
        if (rows.isEmpty() && season == null) {
            year -= 1;
            rows = DriverStandings.compute(raceResultRepository.findByRace_Season(year));
        }
        return new StandingsResponse(year, rows);
    }
}
