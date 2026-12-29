package dev.huelin.pitwallguru.f1data.controller;

import dev.huelin.pitwallguru.f1data.service.Seasons;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Comparator;
import java.util.List;

@RestController
@RequestMapping("/f1/drivers")
public class DriverController {

    private final Seasons seasons;

    public DriverController(Seasons seasons) {
        this.seasons = seasons;
    }

    record DriverResponse(
        String id,
        String name,
        String code,
        String team,
        Integer number,
        String nationality,
        int season
    ) {}

    /** GET /f1/drivers?season=2026 (defaults to the current season) */
    @GetMapping
    public List<DriverResponse> getDrivers(
            @RequestParam(required = false) Integer season) {
        int s = season != null ? season : seasons.current();
        return seasons.lineup(s).stream()
            .sorted(Comparator.comparingInt(d -> d.getDriverNumber() != null ? d.getDriverNumber() : 99))
            .map(d -> new DriverResponse(
                d.getCode(),
                d.getFirstName() + " " + d.getLastName(),
                d.getCode(),
                d.getConstructorName(),
                d.getDriverNumber(),
                d.getNationality(),
                d.getSeason()
            ))
            .toList();
    }
}
