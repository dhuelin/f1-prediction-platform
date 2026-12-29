package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.common.events.RaceResultFinalEvent;
import dev.huelin.pitwallguru.common.events.ResultAmendedEvent;
import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import dev.huelin.pitwallguru.f1data.model.RaceResult;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.publisher.F1EventPublisher;
import dev.huelin.pitwallguru.f1data.repository.RaceResultRepository;
import dev.huelin.pitwallguru.f1data.repository.SessionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.NoSuchElementException;

/**
 * The owner's ruling on a race or sprint (#192): half points when it ended early,
 * or cancelled when it did not take place. Jolpica carries neither, so the owner
 * sets it (F1AdminController) and the session is re-scored. Scoring reads the
 * ruling every time it scores, so a later amendment keeps it.
 */
@Service
public class SessionRulingService {

    private static final Logger log = LoggerFactory.getLogger(SessionRulingService.class);

    private final SessionRepository sessionRepository;
    private final RaceResultRepository raceResultRepository;
    private final F1EventPublisher eventPublisher;
    private final TransactionTemplate tx;
    private final Clock clock;

    public SessionRulingService(SessionRepository sessionRepository, RaceResultRepository raceResultRepository,
                                F1EventPublisher eventPublisher, PlatformTransactionManager transactionManager,
                                Clock clock) {
        this.sessionRepository = sessionRepository;
        this.raceResultRepository = raceResultRepository;
        this.eventPublisher = eventPublisher;
        this.tx = new TransactionTemplate(transactionManager);
        this.clock = clock;
    }

    public record Outcome(String raceId, Session.SessionType session, Session.Ruling ruling, boolean rescored) {}

    /**
     * Sets the ruling and re-scores the session if it has results, or if it is
     * cancelled (scored 0 for everyone who predicted, so no prediction just
     * disappears). A cancelled session stops waiting for results.
     */
    public synchronized Outcome rule(String raceId, Session.SessionType type, Session.Ruling ruling) {
        if (type != Session.SessionType.RACE && type != Session.SessionType.SPRINT) {
            throw new IllegalArgumentException("Only a race or a sprint is scored");
        }
        ResultAmendedEvent event = tx.execute(status -> {
            Session session = sessionRepository.findByRaceIdAndSessionType(raceId, type).stream().findFirst()
                .orElseThrow(() -> new NoSuchElementException("No " + type + " session for race " + raceId));
            Session.Ruling before = session.getRuling();
            List<RaceResult> stored = raceResultRepository.findByRaceIdAndSessionType(raceId, type);
            if (ruling == Session.Ruling.CANCELLED && !session.isCompleted()) {
                session.setCompleted(true);
                session.setCompletedAt(clock.instant());
            } else if (before == Session.Ruling.CANCELLED && ruling != before && stored.isEmpty()) {
                session.setCompleted(false);   // un-cancelled before any results: wait for them again
                session.setCompletedAt(null);
            }
            sessionRepository.save(session);
            sessionRepository.updateRuling(session.getId(), ruling);
            session.setRuling(ruling);
            log.info("Ruling on {} {}: {} -> {}", raceId, type, before, ruling);
            if (before == ruling || (stored.isEmpty() && ruling != Session.Ruling.CANCELLED)) {
                // Nothing to re-score yet: scoring applies the ruling when results arrive
                // (and then replaces any 0 scores from an earlier cancellation).
                return null;
            }
            sessionRepository.resultsChanged(session.getId());
            List<RaceResultFinalEvent.DriverResult> classification = new ArrayList<>();
            String fastestLap = null;
            for (RaceResult row : stored) {
                if (row.isFastestLap()) fastestLap = row.getDriverCode();
                classification.add(new RaceResultFinalEvent.DriverResult(row.getDriverCode(),
                    row.getFinishPosition() != null ? row.getFinishPosition() : 0,
                    RaceResultFinalEvent.DriverStatus.valueOf(row.getStatus().name())));
            }
            return new ResultAmendedEvent(raceId, SessionCompleteEvent.SessionType.valueOf(type.name()),
                classification, "RULING_" + ruling.name(), fastestLap, session.safetyCarsOrUnknown());
        });
        if (event != null) eventPublisher.publishResultAmended(event);   // after commit
        return new Outcome(raceId, type, ruling, event != null);
    }
}
