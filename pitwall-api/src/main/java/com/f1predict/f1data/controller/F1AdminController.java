package com.f1predict.f1data.controller;

import com.f1predict.edge.Admins;
import com.f1predict.f1data.model.Session;
import com.f1predict.f1data.service.SessionRulingService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.NoSuchElementException;
import java.util.UUID;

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
    private final Admins admins;

    public F1AdminController(SessionRulingService rulings, Admins admins) {
        this.rulings = rulings;
        this.admins = admins;
    }

    @PostMapping("/races/{raceId}/ruling")
    public SessionRulingService.Outcome rule(@RequestHeader("X-User-Id") UUID userId,
                                             @PathVariable String raceId,
                                             @RequestParam(defaultValue = "RACE") Session.SessionType session,
                                             @RequestParam Session.Ruling ruling) {
        admins.require(userId);
        try {
            return rulings.rule(raceId, session, ruling);
        } catch (NoSuchElementException e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, e.getMessage());
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        }
    }
}
