package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.f1data.client.OpenF1Client;
import dev.huelin.pitwallguru.f1data.client.SafetyCars;
import dev.huelin.pitwallguru.f1data.dto.LivePositionEventDto;
import dev.huelin.pitwallguru.f1data.dto.LivePositionEventDto.DriverPositionDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1LapDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1PositionDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1SessionDto;
import dev.huelin.pitwallguru.f1data.model.Driver;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.repository.SessionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.Year;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * The live state of the running session. Only the poll methods, called by
 * F1DataPoller, talk to OpenF1; everything a request asks for is read from
 * memory, so the number of viewers never changes the number of calls (#377).
 */
@Service
public class LiveSessionService {

    private static final Logger log = LoggerFactory.getLogger(LiveSessionService.class);
    private static final String LIVE_TOPIC = "/topic/live/";
    private static final Duration SESSION_KEY_CACHE_TTL = Duration.ofMinutes(5);
    /** "No session" and a failed lookup are remembered too, but not for long. */
    private static final Duration NO_SESSION_CACHE_TTL = Duration.ofSeconds(30);
    /** Laps and race control change slowly: with positions every 5 seconds this stays under 30 calls a minute. */
    private static final Duration RACE_STATE_EVERY = Duration.ofSeconds(15);
    /** Long enough to bridge a few failed polls, short enough that nothing looks live for long after the end. */
    private static final Duration FRESH_FOR = Duration.ofMinutes(2);

    /** Bonus bet state of a race; the lap fields are null before the first timed lap. */
    public record RaceState(int scCount, int vscCount, String fastestLapDriverCode, Double fastestLapDuration) {
        static final RaceState NONE = new RaceState(0, 0, null, null);
    }

    private final OpenF1Client openF1Client;
    private final SimpMessagingTemplate messagingTemplate;
    private final SessionRepository sessionRepository;
    private final Seasons seasons;
    private final Clock clock;

    // Written by the poller, read by requests.
    private volatile List<DriverPositionDto> lastPositions = List.of();
    private volatile Instant lastPositionsAt = Instant.EPOCH;
    private volatile RaceState lastRaceState = RaceState.NONE;

    // Used by the poll methods only.
    private int cachedSessionKey = 0;
    private List<String> cachedFor = List.of();
    private Instant cacheExpiresAt = Instant.EPOCH;
    private int raceStateSessionKey = 0;
    private Instant nextRaceStateAt = Instant.EPOCH;

    public LiveSessionService(OpenF1Client openF1Client,
                              SimpMessagingTemplate messagingTemplate,
                              SessionRepository sessionRepository,
                              Seasons seasons,
                              Clock clock) {
        this.clock = clock;
        this.openF1Client = openF1Client;
        this.messagingTemplate = messagingTemplate;
        this.sessionRepository = sessionRepository;
        this.seasons = seasons;
    }

    public synchronized void pollQualifyingState() {
        int sessionKey = resolveSessionKey("Qualifying", "Sprint Shootout");
        if (sessionKey == 0) return;
        // Bonus bets are about the race: nothing to count here.
        lastRaceState = RaceState.NONE;
        raceStateSessionKey = 0;
        broadcast("Qualifying", sessionKey, driverCodes(),
            Session.SessionType.QUALIFYING, Session.SessionType.SPRINT_SHOOTOUT);
    }

    public synchronized void pollLivePositions() {
        // OpenF1 gives a sprint the type "Race".
        int sessionKey = resolveSessionKey("Race", "Sprint");
        if (sessionKey == 0) return;
        Map<Integer, String> codes = driverCodes();
        // First, so a client that reacts to the broadcast reads the new state.
        refreshRaceState(sessionKey, codes);
        broadcast("Race", sessionKey, codes, Session.SessionType.RACE, Session.SessionType.SPRINT);
    }

    // Fetches latest positions from OpenF1 and broadcasts them, with raceId and
    // driver codes, to WebSocket subscribers on /topic/live/race/<raceId> (or
    // /topic/live/<sessionKey> when the race is not known). This used to go
    // through Redis pub/sub to a subscriber in the same process; the in-memory
    // STOMP broker fans out to every connected client directly.
    private void broadcast(String logLabel, int sessionKey, Map<Integer, String> codes, Session.SessionType... dbTypes) {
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

        List<DriverPositionDto> positions = latestByDriver.entrySet().stream()
                .map(e -> new DriverPositionDto(e.getKey(), codes.getOrDefault(e.getKey(), "UNK"), e.getValue()))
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

    /** Safety cars and the fastest lap. What can't be fetched keeps its last value. */
    private void refreshRaceState(int sessionKey, Map<Integer, String> codes) {
        Instant now = clock.instant();
        if (sessionKey != raceStateSessionKey) {
            raceStateSessionKey = sessionKey;
            lastRaceState = RaceState.NONE;
        } else if (now.isBefore(nextRaceStateAt)) {
            return;
        }
        nextRaceStateAt = now.plus(RACE_STATE_EVERY);

        RaceState state = lastRaceState;
        try {
            var messages = openF1Client.fetchRaceControlMessages(sessionKey);
            state = new RaceState(SafetyCars.count(messages), SafetyCars.virtualCount(messages),
                    state.fastestLapDriverCode(), state.fastestLapDuration());
        } catch (Exception e) {
            log.warn("Race poll: failed to fetch race control for session {}: {}", sessionKey, e.getMessage());
        }
        try {
            // OpenF1 has no field for the fastest lap; laps without a time are out laps or unfinished.
            OpenF1LapDto fastest = openF1Client.fetchLaps(sessionKey).stream()
                    .filter(l -> l.driverNumber() != null && l.lapDuration() != null && l.lapDuration() > 0)
                    .min(Comparator.comparing(OpenF1LapDto::lapDuration))
                    .orElse(null);
            if (fastest != null) {
                state = new RaceState(state.scCount(), state.vscCount(),
                        codes.getOrDefault(fastest.driverNumber(), "UNK"), fastest.lapDuration());
            }
        } catch (Exception e) {
            log.warn("Race poll: failed to fetch laps for session {}: {}", sessionKey, e.getMessage());
        }
        lastRaceState = state;
    }

    /**
     * The current positions with driver codes, sorted by position, as last polled.
     * Empty when no session is live. Serves GET /f1/live/positions and the
     * scoring domain's projected scores.
     */
    public List<DriverPositionDto> currentDriverPositions() {
        return isFresh() ? lastPositions : List.of();
    }

    /** When the current positions came from OpenF1; null when no session is live. */
    public Instant currentPositionsAt() {
        return isFresh() ? lastPositionsAt : null;
    }

    /** Safety cars and fastest lap of the running race, as last polled. */
    public RaceState currentRaceState() {
        return isFresh() ? lastRaceState : RaceState.NONE;
    }

    private boolean isFresh() {
        return clock.instant().isBefore(lastPositionsAt.plus(FRESH_FOR));
    }

    private Map<Integer, String> driverCodes() {
        return seasons.lineup(Year.now(clock).getValue()).stream()
                // Reserve drivers can have no number; two numbers must not clash either.
                .filter(d -> d.getDriverNumber() != null)
                .collect(Collectors.toMap(Driver::getDriverNumber, Driver::getCode, (first, second) -> first));
    }

    // Queries the DB for an active session of the given types to resolve the race ID.
    private String resolveActiveRaceId(Session.SessionType... types) {
        Instant now = clock.instant();
        Instant windowStart = now.minus(3, ChronoUnit.HOURS);
        Instant windowEnd = now.plus(30, ChronoUnit.MINUTES);
        for (Session.SessionType type : types) {
            var opt = sessionRepository.findActiveRaceIdByType(type, windowStart, windowEnd);
            if (opt.isPresent()) return opt.get();
        }
        return null;
    }

    // Resolves the OpenF1 session key for an active session of the given types, 0 for none.
    // Caches the answer to avoid hammering the sessions API.
    private int resolveSessionKey(String... sessionTypes) {
        Instant now = clock.instant();
        List<String> types = List.of(sessionTypes);
        boolean sameTypes = types.equals(cachedFor);
        if (sameTypes && now.isBefore(cacheExpiresAt)) return cachedSessionKey;

        Instant windowStart = now.minus(3, ChronoUnit.HOURS);
        Instant windowEnd = now.plus(30, ChronoUnit.MINUTES);

        int found = 0;
        try {
            found = openF1Client.fetchSessions(Year.now(clock).getValue()).stream()
                .filter(s -> s.sessionKey() != null && s.sessionType() != null && s.dateStart() != null)
                .filter(s -> types.stream().anyMatch(s.sessionType()::equalsIgnoreCase))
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
        } catch (Exception e) {
            log.warn("Failed to fetch OpenF1 sessions: {}", e.getMessage());
            // The session found a moment ago is still the running one; an older one is not.
            if (sameTypes && now.isBefore(cacheExpiresAt.plus(SESSION_KEY_CACHE_TTL))) found = cachedSessionKey;
        }

        cachedSessionKey = found;
        cachedFor = types;
        cacheExpiresAt = now.plus(found == 0 ? NO_SESSION_CACHE_TTL : SESSION_KEY_CACHE_TTL);
        return found;
    }
}
