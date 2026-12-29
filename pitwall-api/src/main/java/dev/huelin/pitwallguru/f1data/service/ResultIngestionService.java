package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.common.events.RaceResultFinalEvent;
import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import dev.huelin.pitwallguru.f1data.client.F1Feed;
import dev.huelin.pitwallguru.f1data.client.SafetyCarSource;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaResultDto;
import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.model.RaceResult;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.publisher.F1EventPublisher;
import dev.huelin.pitwallguru.f1data.repository.RaceResultRepository;
import dev.huelin.pitwallguru.f1data.repository.SessionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.OptionalInt;
import java.util.UUID;

/**
 * Closes finished sessions: once a session's start has passed, polls the feed for
 * its results; when they are published, stores them, marks the session completed
 * and publishes SessionCompleteEvent (locks predictions on QUALIFYING and
 * SPRINT_SHOOTOUT) and, for SPRINT and RACE, RaceResultFinalEvent (scoring,
 * standings, results notification).
 *
 * Each session is closed once: a completed session is never polled again; later
 * stewards' changes go through ResultAmendmentService.
 */
@Service
public class ResultIngestionService {

    private static final Logger log = LoggerFactory.getLogger(ResultIngestionService.class);

    /** Do not ask for results before a session can have finished. */
    static final Duration MIN_SESSION_LENGTH = Duration.ofMinutes(45);
    /** Sprint qualifying has no published results; it is closed this long after its start. */
    public static final Duration SHOOTOUT_CLOSE_AFTER = Duration.ofMinutes(90);
    /** Stop polling a session that never got results (cancelled, or a feed gap) after this long. */
    static final Duration GIVE_UP_AFTER = Duration.ofDays(4);
    /**
     * Wait this long after a race or sprint starts for its safety-car count
     * before closing it without one (safety-car bets are then void, #250).
     * Long enough to outlast the next session of the weekend, during which
     * OpenF1 may not serve unauthenticated requests.
     */
    static final Duration WAIT_FOR_SAFETY_CARS = Duration.ofHours(8);

    private final F1Feed feed;
    private final SafetyCarSource safetyCars;
    private final SessionRepository sessionRepository;
    private final RaceResultRepository raceResultRepository;
    private final F1EventPublisher eventPublisher;
    private final TransactionTemplate tx;
    private final Clock clock;

    public ResultIngestionService(F1Feed feed,
                                  SafetyCarSource safetyCars,
                                  SessionRepository sessionRepository,
                                  RaceResultRepository raceResultRepository,
                                  F1EventPublisher eventPublisher,
                                  PlatformTransactionManager transactionManager,
                                  Clock clock) {
        this.feed = feed;
        this.safetyCars = safetyCars;
        this.sessionRepository = sessionRepository;
        this.raceResultRepository = raceResultRepository;
        this.eventPublisher = eventPublisher;
        this.tx = new TransactionTemplate(transactionManager);
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "${pitwall.results.poll-ms:300000}",
               initialDelayString = "${pitwall.results.initial-delay-ms:60000}")
    public void scheduledPoll() {
        try {
            closeFinishedSessions();
        } catch (Exception e) {
            log.warn("Result ingestion run failed: {}", e.getMessage(), e);
        }
    }

    /** What the poll needs to know about a session, read before calling the feed. */
    private record Due(UUID id, String raceId, int season, int round,
                       Session.SessionType type, Instant scheduledAt) {}

    /** Closes every session that has finished and has results; returns how many were closed. */
    public synchronized int closeFinishedSessions() {
        Instant now = clock.instant();
        List<Due> due = tx.execute(status -> sessionRepository
            .findByCompletedFalseAndScheduledAtBetweenOrderByScheduledAtAsc(
                now.minus(GIVE_UP_AFTER), now.minus(MIN_SESSION_LENGTH))
            .stream().map(ResultIngestionService::due).toList());
        if (due == null) return 0;

        int closed = 0;
        for (Due session : due) {
            // One failing session (feed down, bad data) must not hold up the others.
            try {
                if (closeAndPublish(session, now)) closed++;
            } catch (RuntimeException e) {
                log.warn("Could not close {} {}: {}", session.raceId(), session.type(), e.getMessage());
            }
        }
        return closed;
    }

    /**
     * Closes one session that got no results while it was polled (GIVE_UP_AFTER), if they
     * are there now. False if it is closed already, not over yet, or still has none.
     */
    public synchronized boolean closeLate(String raceId, Session.SessionType type) {
        Instant now = clock.instant();
        Due session = tx.execute(status -> sessionRepository.findByRaceIdAndSessionType(raceId, type).stream()
            .filter(s -> !s.isCompleted() && s.getScheduledAt() != null
                && s.getScheduledAt().isBefore(now.minus(MIN_SESSION_LENGTH)))
            .findFirst().map(ResultIngestionService::due).orElse(null));
        return session != null && closeAndPublish(session, now);
    }

    private static Due due(Session s) {
        return new Due(s.getId(), s.getRace().getId(), s.getRace().getSeason(),
            s.getRace().getRound(), s.getSessionType(), s.getScheduledAt());
    }

    private boolean closeAndPublish(Due session, Instant now) {
        List<Object> events = close(session, now);
        // Published after the commit, so listeners see the stored results and the completed session.
        for (Object event : events) {
            if (event instanceof SessionCompleteEvent e) eventPublisher.publishSessionComplete(e);
            else if (event instanceof RaceResultFinalEvent e) eventPublisher.publishRaceResultFinal(e);
        }
        return !events.isEmpty();
    }

    private List<Object> close(Due session, Instant now) {
        // The feed call runs outside any transaction, so a slow upstream holds no DB connection.
        List<JolpicaResultDto> results = List.of();
        if (session.type() == Session.SessionType.SPRINT_SHOOTOUT) {
            // Sprint qualifying has no published results; it is over this long after its start.
            if (now.isBefore(session.scheduledAt().plus(SHOOTOUT_CLOSE_AFTER))) return List.of();
        } else {
            results = feed.fetchSessionResults(session.season(), session.round(), session.type())
                .stream().filter(r -> r.driver() != null && r.driver().code() != null).toList();
            if (results.isEmpty()) return List.of();
        }
        Integer scCount = null;
        if (session.type() == Session.SessionType.RACE || session.type() == Session.SessionType.SPRINT) {
            OptionalInt sc = safetyCars.count(session.season(), session.type(), session.scheduledAt());
            if (sc.isPresent()) {
                scCount = sc.getAsInt();
            } else if (now.isBefore(session.scheduledAt().plus(WAIT_FOR_SAFETY_CARS))) {
                return List.of();   // try again on the next poll
            } else {
                log.warn("Closing {} {} without a safety-car count; safety-car bets are void",
                    session.raceId(), session.type());
            }
        }
        List<JolpicaResultDto> fetched = results;
        Integer safetyCarCount = scCount;
        List<Object> events = tx.execute(status -> store(session.id(), fetched, safetyCarCount, now));
        return events != null ? events : List.of();
    }

    private List<Object> store(UUID sessionId, List<JolpicaResultDto> results, Integer safetyCarCount, Instant now) {
        Session session = sessionRepository.findById(sessionId).orElse(null);
        if (session == null || session.isCompleted()) return List.of();
        Race race = session.getRace();
        Session.SessionType type = session.getSessionType();

        if (!raceResultRepository.findByRaceIdAndSessionType(race.getId(), type).isEmpty()) {
            log.warn("Race {} {} already had stored results; keeping them", race.getId(), type);
        } else {
            for (JolpicaResultDto dto : results) {
                RaceResult row = new RaceResult();
                row.setRace(race);
                row.setSessionType(type);
                row.setDriverCode(dto.driver().code());
                row.setFinishPosition(ResultStatus.position(dto.position()));
                // Qualifying has no status: everyone on the sheet took part.
                row.setStatus(type == Session.SessionType.QUALIFYING
                    ? RaceResult.DriverStatus.CLASSIFIED : ResultStatus.of(dto));
                row.setFastestLap(dto.isFastestLap());
                row.setCreatedAt(now);
                raceResultRepository.save(row);
            }
        }

        List<RaceResultFinalEvent.DriverResult> driverResults = new ArrayList<>();
        String fastestLapDriver = null;
        for (RaceResult row : raceResultRepository.findByRaceIdAndSessionType(race.getId(), type)) {
            if (row.isFastestLap()) fastestLapDriver = row.getDriverCode();
            driverResults.add(new RaceResultFinalEvent.DriverResult(
                row.getDriverCode(),
                row.getFinishPosition() != null ? row.getFinishPosition() : 0,
                RaceResultFinalEvent.DriverStatus.valueOf(row.getStatus().name())));
        }

        session.setCompleted(true);
        session.setCompletedAt(now);
        session.setSafetyCars(safetyCarCount);
        sessionRepository.save(session);

        SessionCompleteEvent.SessionType eventType = SessionCompleteEvent.SessionType.valueOf(type.name());
        List<Object> events = new ArrayList<>();
        events.add(new SessionCompleteEvent(race.getId(), eventType,
            String.valueOf(race.getSeason()), race.getRound()));
        if (type == Session.SessionType.RACE || type == Session.SessionType.SPRINT) {
            // Jolpica has no partial-distance flag (#192); safety cars come from OpenF1 (#250).
            sessionRepository.resultsChanged(session.getId());   // scored, or caught up on, after the commit (#375)
            events.add(new RaceResultFinalEvent(race.getId(), eventType, driverResults,
                false, fastestLapDriver, session.safetyCarsOrUnknown()));
        }
        log.info("Closed {} {} with {} results", race.getId(), type, driverResults.size());
        return events;
    }
}
