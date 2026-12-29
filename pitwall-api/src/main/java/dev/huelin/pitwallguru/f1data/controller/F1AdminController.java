package dev.huelin.pitwallguru.f1data.controller;

import dev.huelin.pitwallguru.edge.Admins;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.client.F1ApiException;
import dev.huelin.pitwallguru.f1data.service.ResultAmendmentService;
import dev.huelin.pitwallguru.f1data.service.ResultIngestionService;
import dev.huelin.pitwallguru.f1data.service.SessionRulingService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

import java.util.NoSuchElementException;
import java.util.UUID;

/**
 * Owner-only F1 data controls (#192). Callers must be signed in (under /f1, so
 * EdgeFilter checks the JWT) and their user id listed in pitwall.admins
 * (PITWALL_ADMINS, comma-separated UUIDs). With the list empty, nobody can.
 *
 * POST /f1/admin/races/{raceId}/ruling?session=RACE&ruling=HALF_POINTS|CANCELLED|NORMAL
 * POST /f1/admin/races/{raceId}/recheck?session=RACE (#408)
 */
@RestController
@RequestMapping("/f1/admin")
public class F1AdminController {

    private final SessionRulingService rulings;
    private final ResultAmendmentService amendments;
    private final ResultIngestionService ingestion;
    private final Admins admins;

    public F1AdminController(SessionRulingService rulings, ResultAmendmentService amendments,
                             ResultIngestionService ingestion, Admins admins) {
        this.rulings = rulings;
        this.amendments = amendments;
        this.ingestion = ingestion;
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

    public record Recheck(String raceId, Session.SessionType session, boolean changed) {}

    /**
     * Fetches the results again, however long ago the race was: the hourly check stops
     * after 48 hours. Changed or late results are stored and scored; otherwise nothing happens.
     */
    @PostMapping("/races/{raceId}/recheck")
    public Recheck recheck(@RequestHeader("X-User-Id") UUID userId,
                           @PathVariable String raceId,
                           @RequestParam(defaultValue = "RACE") Session.SessionType session) {
        admins.require(userId);
        try {
            boolean changed = amendments.recheck(raceId, session) || ingestion.closeLate(raceId, session);
            return new Recheck(raceId, session, changed);
        } catch (NoSuchElementException e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, e.getMessage());
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        } catch (F1ApiException | RestClientException e) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The results feed did not answer. Try again later.");
        }
    }
}
