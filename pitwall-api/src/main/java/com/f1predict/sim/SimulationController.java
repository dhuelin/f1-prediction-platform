package com.f1predict.sim;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Arrays;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Season simulation controls (#190), only in the "sim" profile. Signed-in users
 * whose user id is in pitwall.sim.admins (PITWALL_SIM_ADMINS, comma-separated
 * UUIDs; ids, not usernames, because usernames can be changed) may use them;
 * with the list empty, nobody can. tools/sim/simctl.sh calls these.
 *
 * GET  /sim/state            where the clock is and what comes next
 * POST /sim/advance          jump to the next session start or result
 * POST /sim/clock?at=ISO     move forward to a moment, closing every session on the way
 * POST /sim/auto?seconds=N   advance every N seconds (0 stops)
 */
@RestController
@RequestMapping("/sim")
@Profile("sim")
public class SimulationController {

    private final SimulationService simulation;
    private final Set<UUID> admins;

    public SimulationController(SimulationService simulation,
                                @Value("${pitwall.sim.admins:}") String admins) {
        this.simulation = simulation;
        this.admins = Arrays.stream(admins.split(","))
            .map(String::trim).filter(s -> !s.isEmpty())
            .map(UUID::fromString)
            .collect(Collectors.toUnmodifiableSet());
    }

    @GetMapping("/state")
    public SimulationService.State state(@RequestHeader("X-User-Id") UUID userId) {
        requireAdmin(userId);
        return simulation.state();
    }

    @PostMapping("/advance")
    public SimulationService.State advance(@RequestHeader("X-User-Id") UUID userId) {
        requireAdmin(userId);
        return simulation.advance();
    }

    @PostMapping("/clock")
    public SimulationService.State setClock(@RequestHeader("X-User-Id") UUID userId,
                                            @RequestParam Instant at) {
        requireAdmin(userId);
        try {
            return simulation.moveTo(at);
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        }
    }

    @PostMapping("/auto")
    public SimulationService.State auto(@RequestHeader("X-User-Id") UUID userId,
                                        @RequestParam int seconds) {
        requireAdmin(userId);
        if (seconds < 0 || seconds > 86_400) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "seconds must be between 0 and 86400");
        }
        return simulation.setAutoAdvance(seconds);
    }

    private void requireAdmin(UUID userId) {
        if (!admins.contains(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not a simulation admin");
        }
    }
}
