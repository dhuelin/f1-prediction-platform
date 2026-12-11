package com.f1predict.f1data.controller;

import com.f1predict.f1data.model.Session;
import com.f1predict.f1data.service.SessionRulingService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.Arrays;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Owner-only F1 data controls (#192). Callers must be signed in (under /f1, so
 * EdgeFilter checks the JWT) and their user id listed in pitwall.admins
 * (PITWALL_ADMINS, comma-separated UUIDs). With the list empty, nobody can.
 *
 * POST /f1/admin/races/{raceId}/ruling?session=RACE&ruling=HALF_POINTS|CANCELLED|NORMAL
 */
@RestController
@RequestMapping("/f1/admin")
public class F1AdminController {

    private final SessionRulingService rulings;
    private final Set<UUID> admins;

    public F1AdminController(SessionRulingService rulings, @Value("${pitwall.admins:}") String admins) {
        this.rulings = rulings;
        this.admins = Arrays.stream(admins.split(","))
            .map(String::trim).filter(s -> !s.isEmpty())
            .map(UUID::fromString)
            .collect(Collectors.toUnmodifiableSet());
    }

    @PostMapping("/races/{raceId}/ruling")
    public SessionRulingService.Outcome rule(@RequestHeader("X-User-Id") UUID userId,
                                             @PathVariable String raceId,
                                             @RequestParam(defaultValue = "RACE") Session.SessionType session,
                                             @RequestParam Session.Ruling ruling) {
        if (!admins.contains(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not an admin");
        }
        try {
            return rulings.rule(raceId, session, ruling);
        } catch (NoSuchElementException e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, e.getMessage());
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        }
    }
}
