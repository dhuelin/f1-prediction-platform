package com.f1predict.f1data.service;

import com.f1predict.common.events.RaceResultFinalEvent;
import com.f1predict.common.events.SessionCompleteEvent;
import com.f1predict.f1data.client.F1ApiException;
import com.f1predict.f1data.client.F1Feed;
import com.f1predict.f1data.dto.jolpica.JolpicaResultDto;
import com.f1predict.f1data.model.Race;
import com.f1predict.f1data.model.RaceResult;
import com.f1predict.f1data.model.Session;
import com.f1predict.f1data.publisher.F1EventPublisher;
import com.f1predict.f1data.repository.RaceResultRepository;
import com.f1predict.f1data.repository.SessionRepository;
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
    static final Duration SHOOTOUT_CLOSE_AFTER = Duration.ofMinutes(90);
    /** Stop polling a session that never got results (cancelled, or a feed gap) after this long. */
    static final Duration GIVE_UP_AFTER = Duration.ofDays(4);

    private final F1Feed feed;
    private final SessionRepository sessionRepository;
    private final RaceResultRepository raceResultRepository;
    private final F1EventPublisher eventPublisher;
    private final TransactionTemplate tx;
    private final Clock clock;

    public ResultIngestionService(F1Feed feed,
                                  SessionRepository sessionRepository,
                                  RaceResultRepository raceResultRepository,
                                  F1EventPublisher eventPublisher,
                                  PlatformTransactionManager transactionManager,
                                  Clock clock) {
        this.feed = feed;
        this.sessionRepository = sessionRepository;
        this.raceResultRepository = raceResultRepository;
        this.eventPublisher = eventPublisher;
        this.tx = new TransactionTemplate(transactionManager);
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "${pitwall.results.poll-ms:300000}", initialDelay = 60_000)
    public void scheduledPoll() {
        try {
            closeFinishedSessions();
        } catch (Exception e) {
            log.warn("Result ingestion run failed: {}", e.getMessage(), e);
        }
    }

    /** Closes every session that has finished and has results; returns how many were closed. */
    public synchronized int closeFinishedSessions() {
        Instant now = clock.instant();
        List<UUID> due = sessionRepository
            .findByCompletedFalseAndScheduledAtBetweenOrderByScheduledAtAsc(
                now.minus(GIVE_UP_AFTER), now.minus(MIN_SESSION_LENGTH))
            .stream().map(Session::getId).toList();

        int closed = 0;
        for (UUID id : due) {
            try {
                List<Object> events = tx.execute(status -> closeSession(id, now));
                if (events == null || events.isEmpty()) continue;
                // Published after the commit, so listeners see the stored results and the completed session.
                for (Object event : events) {
                    if (event instanceof SessionCompleteEvent e) eventPublisher.publishSessionComplete(e);
                    else if (event instanceof RaceResultFinalEvent e) eventPublisher.publishRaceResultFinal(e);
                }
                closed++;
            } catch (F1ApiException e) {
                log.warn("Results for session {} not fetched: {}", id, e.getMessage());
            }
        }
        return closed;
    }

    private List<Object> closeSession(UUID sessionId, Instant now) {
        Session session = sessionRepository.findById(sessionId).orElse(null);
        if (session == null || session.isCompleted()) return List.of();
        Race race = session.getRace();
        Session.SessionType type = session.getSessionType();

        List<JolpicaResultDto> results = List.of();
        if (type == Session.SessionType.SPRINT_SHOOTOUT) {
            if (now.isBefore(session.getScheduledAt().plus(SHOOTOUT_CLOSE_AFTER))) return List.of();
        } else {
            results = feed.fetchSessionResults(race.getSeason(), race.getRound(), type)
                .stream().filter(r -> r.driver() != null && r.driver().code() != null).toList();
            if (results.isEmpty()) return List.of();
        }

        List<RaceResultFinalEvent.DriverResult> driverResults = new ArrayList<>();
        String fastestLapDriver = null;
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
                    ? RaceResult.DriverStatus.CLASSIFIED : ResultStatus.of(dto.status()));
                row.setFastestLap(dto.isFastestLap());
                row.setCreatedAt(now);
                raceResultRepository.save(row);
            }
        }
        for (RaceResult row : raceResultRepository.findByRaceIdAndSessionType(race.getId(), type)) {
            if (row.isFastestLap()) fastestLapDriver = row.getDriverCode();
            driverResults.add(new RaceResultFinalEvent.DriverResult(
                row.getDriverCode(),
                row.getFinishPosition() != null ? row.getFinishPosition() : 0,
                RaceResultFinalEvent.DriverStatus.valueOf(row.getStatus().name())));
        }

        session.setCompleted(true);
        session.setCompletedAt(now);
        sessionRepository.save(session);

        SessionCompleteEvent.SessionType eventType = SessionCompleteEvent.SessionType.valueOf(type.name());
        List<Object> events = new ArrayList<>();
        events.add(new SessionCompleteEvent(race.getId(), eventType,
            String.valueOf(race.getSeason()), race.getRound()));
        if (type == Session.SessionType.RACE || type == Session.SessionType.SPRINT) {
            // Jolpica has neither safety-car counts nor a partial-distance flag; see #192.
            events.add(new RaceResultFinalEvent(race.getId(), eventType, driverResults,
                false, fastestLapDriver, 0));
        }
        log.info("Closed {} {} with {} results", race.getId(), type, driverResults.size());
        return events;
    }
}
