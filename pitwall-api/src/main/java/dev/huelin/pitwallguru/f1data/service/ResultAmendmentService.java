package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.common.events.RaceResultFinalEvent;
import dev.huelin.pitwallguru.common.events.ResultAmendedEvent;
import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import dev.huelin.pitwallguru.f1data.client.F1Feed;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaResultDto;
import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.model.RaceResult;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.publisher.F1EventPublisher;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import dev.huelin.pitwallguru.f1data.repository.RaceResultRepository;
import dev.huelin.pitwallguru.f1data.repository.SessionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * Picks up results changed after they were scored (stewards' penalties,
 * disqualifications, a corrected fastest lap, drivers missing from the first
 * results) for races and sprints of the last 48 hours, stores them and asks
 * scoring to re-score the session (#192, #408). The owner can have an older one
 * checked with F1AdminController.
 *
 * The event carries the session's whole updated classification, not just the
 * drivers that changed: one penalty moves everyone behind that driver up a place,
 * and scoring rebuilds the finishing order from the list it is given.
 */
@Service
public class ResultAmendmentService {

    private static final Logger log = LoggerFactory.getLogger(ResultAmendmentService.class);
    private static final List<Session.SessionType> SCORED = List.of(Session.SessionType.SPRINT, Session.SessionType.RACE);

    private final F1Feed feed;
    private final Clock clock;
    private final RaceRepository raceRepository;
    private final RaceResultRepository raceResultRepository;
    private final SessionRepository sessionRepository;
    private final F1EventPublisher eventPublisher;
    private final TransactionTemplate tx;

    public ResultAmendmentService(F1Feed feed,
                                  RaceRepository raceRepository,
                                  RaceResultRepository raceResultRepository,
                                  SessionRepository sessionRepository,
                                  F1EventPublisher eventPublisher,
                                  Clock clock,
                                  PlatformTransactionManager transactionManager) {
        this.feed = feed;
        this.clock = clock;
        this.raceRepository = raceRepository;
        this.raceResultRepository = raceResultRepository;
        this.sessionRepository = sessionRepository;
        this.eventPublisher = eventPublisher;
        this.tx = new TransactionTemplate(transactionManager);
    }

    /** Hourly; the season simulation also calls it when a replayed amendment is due. Returns sessions amended. */
    @Scheduled(cron = "0 0 * * * *")
    public synchronized int checkForAmendments() {
        Instant now = clock.instant();
        // A sprint runs the day before its race, so look ahead too.
        List<Race> recent = raceRepository.findByRaceDateBetween(now.minus(48, ChronoUnit.HOURS),
            now.plus(2, ChronoUnit.DAYS));
        int amended = 0;
        for (Race race : recent) {
            for (Session.SessionType type : SCORED) {
                try {
                    if (check(race, type)) amended++;
                } catch (RuntimeException e) {
                    log.warn("Amendment check failed for {} {}: {}", race.getId(), type, e.getMessage());
                }
            }
        }
        return amended;
    }

    /** Checks one race or sprint now, however long ago it was. True if its results changed and are re-scored. */
    public synchronized boolean recheck(String raceId, Session.SessionType type) {
        if (!SCORED.contains(type)) throw new IllegalArgumentException("Only a race or a sprint is scored");
        return check(raceRepository.findById(raceId)
            .orElseThrow(() -> new NoSuchElementException("No race " + raceId)), type);
    }

    private boolean check(Race race, Session.SessionType type) {
        // Feed call outside a transaction; the update in one.
        List<JolpicaResultDto> all = feed.fetchSessionResults(race.getSeason(), race.getRound(), type);
        List<JolpicaResultDto> latest = all.stream().filter(r -> r.driver() != null && r.driver().code() != null).toList();
        if (latest.isEmpty()) return false;
        if (latest.size() < all.size()) {
            log.warn("{} driver(s) without a code in the results of {} {}", all.size() - latest.size(), race.getId(), type);
        }
        ResultAmendedEvent event = tx.execute(s -> applyChanges(race, type, latest));
        if (event == null) return false;
        eventPublisher.publishResultAmended(event);   // after commit
        return true;
    }

    private ResultAmendedEvent applyChanges(Race race, Session.SessionType type, List<JolpicaResultDto> latest) {
        List<RaceResult> stored = new ArrayList<>(raceResultRepository.findByRaceIdAndSessionType(race.getId(), type));
        if (stored.isEmpty()) return null;   // not ingested yet: ingestion, not amendment, handles it
        int storedBefore = stored.size();
        Map<String, RaceResult> storedByDriver = new HashMap<>();
        for (RaceResult r : stored) storedByDriver.put(r.getDriverCode(), r);

        boolean dsq = false, added = false, positions = false, fastestLap = false;
        for (JolpicaResultDto dto : latest) {
            RaceResult row = storedByDriver.get(dto.driver().code());
            Integer newPosition = ResultStatus.position(dto.position());
            RaceResult.DriverStatus newStatus = ResultStatus.of(dto);
            if (row == null) {
                // The first results came without this driver (#408).
                row = new RaceResult();
                row.setRace(race);
                row.setSessionType(type);
                row.setDriverCode(dto.driver().code());
                row.setFinishPosition(newPosition);
                row.setStatus(newStatus);
                row.setFastestLap(dto.isFastestLap());
                row.setCreatedAt(clock.instant());
                raceResultRepository.save(row);
                storedByDriver.put(row.getDriverCode(), row);
                stored.add(row);
                added = true;
                continue;
            }
            boolean moved = !Objects.equals(row.getFinishPosition(), newPosition) || row.getStatus() != newStatus;
            boolean lapChanged = row.isFastestLap() != dto.isFastestLap();
            if (!moved && !lapChanged) continue;
            if (moved && newStatus == RaceResult.DriverStatus.DSQ && row.getStatus() != newStatus) dsq = true;
            else if (moved) positions = true;
            if (lapChanged) fastestLap = true;
            row.setFinishPosition(newPosition);
            row.setStatus(newStatus);
            row.setFastestLap(dto.isFastestLap());
            row.setAmendedAt(clock.instant());
            raceResultRepository.save(row);
        }
        // A corrected driver code: the old row would push everyone behind it down a place.
        // Only when the feed isn't shorter, because a short list may just be incomplete.
        Set<String> listed = new HashSet<>();
        for (JolpicaResultDto dto : latest) listed.add(dto.driver().code());
        if (added && latest.size() >= storedBefore) {
            List<RaceResult> gone = stored.stream().filter(r -> !listed.contains(r.getDriverCode())).toList();
            raceResultRepository.deleteAll(gone);
            stored.removeAll(gone);
        }
        if (!dsq && !added && !positions && !fastestLap) return null;

        String reason = dsq ? "POST_RACE_DSQ" : added ? "RESULTS_COMPLETED" : positions ? "POST_RACE_TIME_PENALTY" : "FASTEST_LAP_AMENDED";
        List<RaceResultFinalEvent.DriverResult> classification = new ArrayList<>();
        String fastestLapDriver = null;
        for (RaceResult row : stored) {
            if (row.isFastestLap()) fastestLapDriver = row.getDriverCode();
            classification.add(new RaceResultFinalEvent.DriverResult(row.getDriverCode(),
                row.getFinishPosition() != null ? row.getFinishPosition() : 0,
                RaceResultFinalEvent.DriverStatus.valueOf(row.getStatus().name())));
        }
        log.info("Results of {} {} amended ({}); re-scoring", race.getId(), type, reason);
        // The safety-car count stored at ingestion (#250), so a re-score keeps those bets as they were.
        Optional<Session> session = sessionRepository.findByRaceIdAndSessionType(race.getId(), type).stream().findFirst();
        session.ifPresent(s -> sessionRepository.resultsChanged(s.getId()));
        int safetyCars = session.map(Session::safetyCarsOrUnknown).orElse(RaceResultFinalEvent.SAFETY_CARS_UNKNOWN);
        return new ResultAmendedEvent(race.getId(), SessionCompleteEvent.SessionType.valueOf(type.name()),
            classification, reason, fastestLapDriver, safetyCars);
    }
}
