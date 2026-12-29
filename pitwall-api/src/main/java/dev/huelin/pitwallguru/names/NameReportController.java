package dev.huelin.pitwallguru.names;

import dev.huelin.pitwallguru.edge.Admins;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;

/**
 * Reporting an offensive name, and what the owner does about it (#387). Under
 * /leagues, where names are seen: nginx already sends that prefix to the API.
 */
@RestController
@RequestMapping("/leagues/names/reports")
public class NameReportController {

    public record Target(@NotNull NameKind kind, @NotNull UUID id) {}

    private final NameReportService reports;
    private final Admins admins;

    public NameReportController(NameReportService reports, Admins admins) {
        this.reports = reports;
        this.admins = admins;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void report(@RequestHeader("X-User-Id") UUID userId, @Valid @RequestBody Target target) {
        reports.report(userId, target.kind(), target.id());
    }

    /** Owner only. */
    @GetMapping
    public List<NameReportService.ReportedName> open(@RequestHeader("X-User-Id") UUID userId) {
        admins.require(userId);
        return reports.open();
    }

    /** Owner only: replaces the name with a neutral one. */
    @PostMapping("/reset")
    public Map<String, String> reset(@RequestHeader("X-User-Id") UUID userId, @Valid @RequestBody Target target) {
        admins.require(userId);
        return Map.of("name", reports.reset(target.kind(), target.id()));
    }

    /** Owner only: the name may stay. */
    @PostMapping("/keep")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void keep(@RequestHeader("X-User-Id") UUID userId, @Valid @RequestBody Target target) {
        admins.require(userId);
        reports.keep(target.kind(), target.id());
    }

    @ExceptionHandler(NoSuchElementException.class)
    @ResponseStatus(HttpStatus.NOT_FOUND)
    void notFound() {}

    /** With its message: Spring Boot's own error body leaves it out. */
    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> status(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("message", e.getReason() == null ? "" : e.getReason()));
    }
}
