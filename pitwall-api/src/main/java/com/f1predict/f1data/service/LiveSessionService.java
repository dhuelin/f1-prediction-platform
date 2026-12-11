package com.f1predict.f1data.service;

import com.f1predict.f1data.client.OpenF1Client;
import com.f1predict.f1data.dto.LivePositionEventDto;
import com.f1predict.f1data.dto.LivePositionEventDto.DriverPositionDto;
import com.f1predict.f1data.dto.openf1.OpenF1PositionDto;
import com.f1predict.f1data.dto.openf1.OpenF1SessionDto;
import com.f1predict.f1data.model.Driver;
import com.f1predict.f1data.model.Session;
import com.f1predict.f1data.repository.DriverRepository;
import com.f1predict.f1data.repository.SessionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.Year;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class LiveSessionService {

    private static final Logger log = LoggerFactory.getLogger(LiveSessionService.class);
    private static final Duration SESSION_KEY_CACHE_TTL = Duration.ofMinutes(5);

    private final OpenF1Client openF1Client;
    private static final String LIVE_TOPIC = "/topic/live/";

    private final SimpMessagingTemplate messagingTemplate;
    private final SessionRepository sessionRepository;
    private final DriverRepository driverRepository;
    private final Clock clock;

    // The last positions a poll broadcast, so requests (GET /f1/live/positions,
    // projected scores) read memory instead of calling OpenF1 on a request thread.
    private static final Duration POSITIONS_FRESH_FOR = Duration.ofSeconds(60);
    private volatile List<DriverPositionDto> lastPositions = List.of();
    private volatile Instant lastPositionsAt = Instant.EPOCH;

    private int cachedSessionKey = 0;
    private Instant cacheExpiresAt = Instant.EPOCH;

    public LiveSessionService(OpenF1Client openF1Client,
                              SimpMessagingTemplate messagingTemplate,
                              SessionRepository sessionRepository,
                              DriverRepository driverRepository,
                              Clock clock) {
        this.clock = clock;
        this.openF1Client = openF1Client;
        this.messagingTemplate = messagingTemplate;
        this.sessionRepository = sessionRepository;
        this.driverRepository = driverRepository;
    }

    /** Returns the currently cached OpenF1 session key, or 0 if no session is active. */
    public synchronized int getActiveSessionKey() {
        return (cachedSessionKey != 0 && clock.instant().isBefore(cacheExpiresAt)) ? cachedSessionKey : 0;
    }

    public void pollQualifyingState() {
        broadcast("Qualifying", new Session.SessionType[]{
            Session.SessionType.QUALIFYING, Session.SessionType.SPRINT_SHOOTOUT},
            "Qualifying", "Sprint Shootout");
    }

    public void pollLivePositions() {
        broadcast("Race", new Session.SessionType[]{
            Session.SessionType.RACE, Session.SessionType.SPRINT},
            "Race", "Sprint");
    }

    // Fetches latest positions from OpenF1 and broadcasts them, with raceId and
    // driver codes, to WebSocket subscribers on /topic/live/race/<raceId> (or
    // /topic/live/<sessionKey> when the race is not known). This used to go
    // through Redis pub/sub to a subscriber in the same process; the in-memory
    // STOMP broker fans out to every connected client directly.
    private void broadcast(String logLabel, Session.SessionType[] dbTypes, String... openF1Types) {
        int sessionKey = resolveSessionKey(openF1Types);
        if (sessionKey == 0) {
            log.debug("{} poll: no active OpenF1 session found", logLabel);
            return;
        }

        List<OpenF1PositionDto> raw;
        try {
            raw = openF1Client.fetchLivePositions(sessionKey);
        } catch (Exception e) {
            log.warn("{} poll: failed to fetch positions for session {}: {}", logLabel, sessionKey, e.getMessage());
            return;
        }

        if (raw.isEmpty()) return;

        // OpenF1 returns all historical position records; keep the latest per driver.
        Map<Integer, Integer> latestByDriver = new LinkedHashMap<>();
        for (OpenF1PositionDto p : raw) {
            if (p.driverNumber() != null && p.position() != null) {
                latestByDriver.put(p.driverNumber(), p.position());
            }
        }

        Map<Integer, String> driverCodeByNumber = driverRepository
                .findBySeason(Year.now(clock).getValue())
                .stream()
                // Reserve drivers can have no number; two numbers must not clash either.
                .filter(d -> d.getDriverNumber() != null)
                .collect(Collectors.toMap(Driver::getDriverNumber, Driver::getCode, (first, second) -> first));

        List<DriverPositionDto> positions = latestByDriver.entrySet().stream()
                .map(e -> new DriverPositionDto(
                        e.getKey(),
                        driverCodeByNumber.getOrDefault(e.getKey(), "UNK"),
                        e.getValue()))
                .sorted((a, b) -> Integer.compare(a.position(), b.position()))
                .toList();

        String raceId = resolveActiveRaceId(dbTypes);
        LivePositionEventDto event = new LivePositionEventDto(sessionKey, raceId, clock.instant(), positions);
        lastPositions = positions;
        lastPositionsAt = event.timestamp();
        String topicSuffix = raceId != null ? "race/" + raceId : String.valueOf(sessionKey);
        messagingTemplate.convertAndSend(LIVE_TOPIC + topicSuffix, event);
        log.debug("{} poll: broadcast {} positions to {}{}", logLabel, positions.size(), LIVE_TOPIC, topicSuffix);
    }

    /**
     * Returns the latest deduplicated positions for the currently active Race or Sprint session,
     * falling back to Qualifying if no race session is active.
     * Returns an empty list when no session is live.
     */
    public List<OpenF1PositionDto> fetchCurrentPositions() {
        int sessionKey = resolveSessionKey("Race", "Sprint");
        if (sessionKey == 0) {
            sessionKey = resolveSessionKey("Qualifying", "Sprint Shootout");
        }
        if (sessionKey == 0) return List.of();

        List<OpenF1PositionDto> raw;
        try {
            raw = openF1Client.fetchLivePositions(sessionKey);
        } catch (Exception e) {
            log.warn("fetchCurrentPositions: failed to fetch positions for session {}: {}", sessionKey, e.getMessage());
            return List.of();
        }

        Map<Integer, OpenF1PositionDto> latest = new LinkedHashMap<>();
        for (OpenF1PositionDto p : raw) {
            if (p.driverNumber() != null && p.position() != null) {
                latest.put(p.driverNumber(), p);
            }
        }
        return List.copyOf(latest.values());
    }

    /**
     * The current positions with driver codes, sorted by position: the last
     * poll's broadcast when it is under a minute old, else a fetch from OpenF1.
     * Serves GET /f1/live/positions and the scoring domain's projected scores.
     */
    public List<DriverPositionDto> currentDriverPositions() {
        if (clock.instant().isBefore(lastPositionsAt.plus(POSITIONS_FRESH_FOR))) {
            return lastPositions;
        }
        List<OpenF1PositionDto> raw = fetchCurrentPositions();
        if (raw.isEmpty()) return List.of();

        Map<Integer, String> driverCodeByNumber = driverRepository
                .findBySeason(Year.now(clock).getValue())
                .stream()
                // Reserve drivers can have no number; two numbers must not clash either.
                .filter(d -> d.getDriverNumber() != null)
                .collect(Collectors.toMap(Driver::getDriverNumber, Driver::getCode, (first, second) -> first));

        return raw.stream()
                .map(p -> new DriverPositionDto(
                        p.driverNumber(),
                        driverCodeByNumber.getOrDefault(p.driverNumber(), "UNK"),
                        p.position()))
                .sorted((a, b) -> Integer.compare(a.position(), b.position()))
                .toList();
    }

    // Queries the DB for an active session of the given types to resolve the race ID.
    private String resolveActiveRaceId(Session.SessionType[] types) {
        Instant now = clock.instant();
        Instant windowStart = now.minus(3, ChronoUnit.HOURS);
        Instant windowEnd = now.plus(30, ChronoUnit.MINUTES);
        for (Session.SessionType type : types) {
            var opt = sessionRepository.findActiveRaceIdByType(type, windowStart, windowEnd);
            if (opt.isPresent()) return opt.get();
        }
        return null;
    }

    // Resolves the OpenF1 session key for an active session of the given types.
    // Caches the result for SESSION_KEY_CACHE_TTL to avoid hammering the sessions API.
    private synchronized int resolveSessionKey(String... sessionTypes) {
        if (cachedSessionKey != 0 && clock.instant().isBefore(cacheExpiresAt)) {
            return cachedSessionKey;
        }

        int year = Year.now(clock).getValue();
        Instant now = clock.instant();
        Instant windowStart = now.minus(3, ChronoUnit.HOURS);
        Instant windowEnd = now.plus(30, ChronoUnit.MINUTES);

        List<OpenF1SessionDto> sessions;
        try {
            sessions = openF1Client.fetchSessions(year);
        } catch (Exception e) {
            log.warn("Failed to fetch OpenF1 sessions: {}", e.getMessage());
            return 0;
        }

        int found = sessions.stream()
                .filter(s -> s.sessionKey() != null && s.sessionType() != null && s.dateStart() != null)
                .filter(s -> matchesType(s.sessionType(), sessionTypes))
                .filter(s -> {
                    try {
                        Instant start = Instant.parse(s.dateStart());
                        return start.isAfter(windowStart) && start.isBefore(windowEnd);
                    } catch (Exception e) {
                        return false;
                    }
                })
                .mapToInt(OpenF1SessionDto::sessionKey)
                .findFirst()
                .orElse(0);

        cachedSessionKey = found;
        cacheExpiresAt = clock.instant().plus(SESSION_KEY_CACHE_TTL);
        return found;
    }

    private boolean matchesType(String sessionType, String[] types) {
        for (String t : types) {
            if (t.equalsIgnoreCase(sessionType)) return true;
        }
        return false;
    }
}
