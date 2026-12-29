package dev.huelin.pitwallguru.f1data.controller;

import dev.huelin.pitwallguru.f1data.service.LiveSessionService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;

/** Reads what the poller last stored; a request never calls OpenF1 (#377). */
@RestController
@RequestMapping("/f1/live")
public class LiveController {

    private final LiveSessionService liveSessionService;

    public LiveController(LiveSessionService liveSessionService) {
        this.liveSessionService = liveSessionService;
    }

    record DriverPositionEntry(int driverNumber, String driverCode, int position) {}
    /** @param updatedAt when the positions came from the feed, null when nothing is live */
    record LivePositionsResponse(List<DriverPositionEntry> positions, Instant updatedAt) {}
    record RaceStateResponse(int scCount, int vscCount, String fastestLapDriverCode,
                              Double fastestLapDuration, List<String> dnfDriverCodes) {}

    @GetMapping("/positions")
    public ResponseEntity<LivePositionsResponse> getCurrentPositions() {
        List<DriverPositionEntry> entries = liveSessionService.currentDriverPositions().stream()
                .map(p -> new DriverPositionEntry(p.driverNumber(), p.driverCode(), p.position()))
                .toList();
        return ResponseEntity.ok(new LivePositionsResponse(entries, liveSessionService.currentPositionsAt()));
    }

    /**
     * Bonus bet state of the running race: SC/VSC deployment count and the
     * current fastest lap. Empty when none is running.
     */
    @GetMapping("/race-state")
    public ResponseEntity<RaceStateResponse> getRaceState() {
        LiveSessionService.RaceState state = liveSessionService.currentRaceState();
        return ResponseEntity.ok(new RaceStateResponse(state.scCount(), state.vscCount(),
                state.fastestLapDriverCode(), state.fastestLapDuration(), List.of()));
    }
}
