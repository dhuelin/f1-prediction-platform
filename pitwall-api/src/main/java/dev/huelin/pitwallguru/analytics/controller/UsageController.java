package dev.huelin.pitwallguru.analytics.controller;

import dev.huelin.pitwallguru.analytics.usage.UsageReport;
import dev.huelin.pitwallguru.analytics.usage.UsageReportService;
import dev.huelin.pitwallguru.edge.Admins;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;

/** How the apps are used (#351). Owner only: see {@link Admins}. */
@RestController
@RequestMapping("/analytics/usage")
public class UsageController {

    private final UsageReportService reports;
    private final Admins admins;

    public UsageController(UsageReportService reports, Admins admins) {
        this.reports = reports;
        this.admins = admins;
    }

    @GetMapping
    public UsageReport usage(@RequestHeader("X-User-Id") UUID userId, @RequestParam(defaultValue = "28") int days) {
        admins.require(userId);
        if (days < 1 || days > 366) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "days must be 1 to 366");
        }
        // Real days, also when the season simulation moves the app's clock.
        return reports.report(LocalDate.now(ZoneOffset.UTC), days);
    }
}
