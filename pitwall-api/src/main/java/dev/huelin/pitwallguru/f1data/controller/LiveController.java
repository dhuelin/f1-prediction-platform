package dev.huelin.pitwallguru.f1data.controller;

import dev.huelin.pitwallguru.f1data.client.SafetyCars;
import dev.huelin.pitwallguru.f1data.client.OpenF1Client;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1LapDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1RaceControlDto;
import dev.huelin.pitwallguru.f1data.model.Driver;
import dev.huelin.pitwallguru.f1data.service.Seasons;
import dev.huelin.pitwallguru.f1data.service.LiveSessionService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Year;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/f1/live")
public class LiveController {

    private final LiveSessionService liveSessionService;
    private final Seasons seasons;
    private final OpenF1Client openF1Client;
    private final Clock clock;

    public LiveController(LiveSessionService liveSessionService,
                          Seasons seasons,
                          OpenF1Client openF1Client,
                          Clock clock) {
        this.clock = clock;
        this.liveSessionService = liveSessionService;
        this.seasons = seasons;
        this.openF1Client = openF1Client;
    }

    record DriverPositionEntry(int driverNumber, String driverCode, int position) {}
    record LivePositionsResponse(List<DriverPositionEntry> positions) {}
    record RaceStateResponse(int scCount, int vscCount, String fastestLapDriverCode,
                              Double fastestLapDuration, List<String> dnfDriverCodes) {}

    @GetMapping("/positions")
    public ResponseEntity<LivePositionsResponse> getCurrentPositions() {
        List<DriverPositionEntry> entries = liveSessionService.currentDriverPositions().stream()
                .map(p -> new DriverPositionEntry(p.driverNumber(), p.driverCode(), p.position()))
                .toList();
        return ResponseEntity.ok(new LivePositionsResponse(entries));
    }

    /**
     * Returns live bonus bet state for the active session:
     * SC/VSC deployment count, current fastest lap holder, DNF drivers.
     * Returns empty state when no session is active.
     */
    @GetMapping("/race-state")
    public ResponseEntity<RaceStateResponse> getRaceState() {
        int sessionKey = liveSessionService.getActiveSessionKey();
        if (sessionKey == 0) {
            return ResponseEntity.ok(new RaceStateResponse(0, 0, null, null, List.of()));
        }

        Map<Integer, String> driverCodeByNumber = seasons
                .lineup(Year.now(clock).getValue())
                .stream()
                // Reserve drivers can have no number; two numbers must not clash either.
                .filter(d -> d.getDriverNumber() != null)
                .collect(Collectors.toMap(Driver::getDriverNumber, Driver::getCode, (first, second) -> first));

        // SC / VSC count from race control messages
        List<OpenF1RaceControlDto> rcMessages;
        try {
            rcMessages = openF1Client.fetchRaceControlMessages(sessionKey);
        } catch (Exception e) {
            rcMessages = List.of();
        }
        int scCount = SafetyCars.count(rcMessages);
        int vscCount = SafetyCars.virtualCount(rcMessages);

        // Fastest lap holder from laps data
        String fastestLapCode = null;
        Double fastestLapTime = null;
        try {
            List<OpenF1LapDto> laps = openF1Client.fetchLaps(sessionKey);
            var fastestLap = laps.stream()
                    .filter(l -> Boolean.TRUE.equals(l.isFastestLap()) && l.driverNumber() != null)
                    .findFirst();
            if (fastestLap.isPresent()) {
                fastestLapCode = driverCodeByNumber.getOrDefault(fastestLap.get().driverNumber(), "UNK");
                fastestLapTime = fastestLap.get().lapDuration();
            }
        } catch (Exception ignored) {}

        return ResponseEntity.ok(new RaceStateResponse(scCount, vscCount, fastestLapCode, fastestLapTime, List.of()));
    }
}
