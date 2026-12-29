package dev.huelin.pitwallguru.sim;

import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaRaceDto;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.service.ResultAmendmentService;
import dev.huelin.pitwallguru.f1data.service.ResultIngestionService;
import dev.huelin.pitwallguru.f1data.service.SessionRulingService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.ScheduledFuture;

/**
 * Drives a season simulation (#190): moves the simulated clock from one
 * moment of the replayed season to the next and closes whatever has finished,
 * so predictions open and lock, results arrive and leagues get scored exactly
 * as on real weekends. Can also step forward on its own at a fixed interval.
 *
 * The clock position and the interval are saved in sim_state, so a restart
 * resumes where the replay was.
 */
@Service
@Profile("sim")
public class SimulationService {

    private static final Logger log = LoggerFactory.getLogger(SimulationService.class);

    /** A moment worth stopping at: a session starting, or its results coming out. */
    public record Milestone(Instant at, String raceId, String raceName, Session.SessionType session, String what) {}

    static final String AMENDED = "amended";
    /** "ruling HALF_POINTS" / "ruling CANCELLED": the owner's switch, as in F1AdminController. */
    static final String RULING_PREFIX = "ruling ";

    public record State(Instant now, int season, Milestone next, int autoAdvanceSeconds, int remainingMilestones) {}

    private final SimulationClock clock;
    private final ReplaySeason season;
    private final ResultIngestionService ingestion;
    private final ResultAmendmentService amendments;
    private final SessionRulingService rulings;
    private final SimStateRepository stateRepository;
    private final TaskScheduler scheduler;
    private final List<Milestone> milestones;

    private ScheduledFuture<?> autoTask;
    private int autoAdvanceSeconds;
    /** Bumped on every start/stop, so a run that fired just before a stop does nothing. */
    private long autoGeneration;

    public SimulationService(SimulationClock clock, ReplaySeason season, ResultIngestionService ingestion,
                             ResultAmendmentService amendments, SessionRulingService rulings,
                             SimStateRepository stateRepository,
                             @Qualifier("taskScheduler") TaskScheduler scheduler) {
        this.clock = clock;
        this.season = season;
        this.ingestion = ingestion;
        this.amendments = amendments;
        this.rulings = rulings;
        this.stateRepository = stateRepository;
        this.scheduler = scheduler;
        this.milestones = milestones(season);
    }

    static List<Milestone> milestones(ReplaySeason season) {
        List<Milestone> out = new ArrayList<>();
        for (JolpicaRaceDto race : season.races()) {
            String raceId = season.season() + "-" + String.format("%02d", Integer.parseInt(race.round()));
            for (Session.SessionType type : Session.SessionType.values()) {
                Instant start = ReplayF1Feed.sessionStart(race, type);
                if (start == null) continue;
                // Just after the start: predictions for this session's race are now closed.
                out.add(new Milestone(start.plusSeconds(1), raceId, race.raceName(), type, "started"));
                if (type == Session.SessionType.SPRINT_SHOOTOUT) {
                    // No published results: it closes (and locks sprint predictions) on time.
                    out.add(new Milestone(start.plus(ResultIngestionService.SHOOTOUT_CLOSE_AFTER).plusSeconds(60),
                        raceId, race.raceName(), type, "closed"));
                } else {
                    int round = Integer.parseInt(race.round());
                    if (!season.cancelled(round, type)) {
                        out.add(new Milestone(season.resultsAt(round, type).plusSeconds(60),
                            raceId, race.raceName(), type, "results"));
                    }
                    Instant ruled = season.ruledAt(round, type);
                    if (ruled != null) {
                        out.add(new Milestone(ruled, raceId, race.raceName(), type,
                            RULING_PREFIX + season.ruling(round, type).name()));
                    }
                    Instant amended = season.amendedAt(round, type);
                    if (amended != null) {
                        out.add(new Milestone(amended.plusSeconds(60), raceId, race.raceName(), type, AMENDED));
                    }
                }
            }
        }
        out.sort(Comparator.comparing(Milestone::at));
        return List.copyOf(out);
    }

    /** The saved clock is restored with the clock bean (SimulationConfig); this restarts auto-advance. */
    @EventListener(ApplicationReadyEvent.class)
    public synchronized void resume() {
        stateRepository.findById(SimState.ID).ifPresent(saved -> {
            log.info("Season simulation resumed at {}", clock.instant());
            if (saved.getAutoAdvanceSeconds() > 0) startAuto(saved.getAutoAdvanceSeconds());
        });
    }

    public synchronized State state() {
        Instant now = clock.instant();
        List<Milestone> ahead = milestones.stream().filter(m -> m.at().isAfter(now)).toList();
        return new State(now, season.season(), ahead.isEmpty() ? null : ahead.get(0),
            autoAdvanceSeconds, ahead.size());
    }

    /** Jumps to the next milestone and closes what has finished. Null when the season is over. */
    public synchronized State advance() {
        Milestone next = state().next();
        if (next == null) {
            stopAuto();
            save();
            return state();
        }
        return moveTo(next.at());
    }

    /**
     * Moves the clock forward to {@code at}, stopping at every milestone on the way
     * so each session is closed and scored in race order (the ingestion job only
     * looks a few days back). Never backwards: that would reopen deadlines of
     * races that are already scored. To replay from the start, use a fresh database.
     */
    public synchronized State moveTo(Instant at) {
        Instant now = clock.instant();
        if (at.isBefore(now)) {
            throw new IllegalArgumentException("The simulated clock only moves forward; it is at " + now);
        }
        int closed = 0;
        Instant lastStop = null;
        for (Milestone m : milestones) {
            if (m.at().isAfter(now) && !m.at().isAfter(at)) {
                if (!m.at().equals(lastStop)) {
                    clock.setTo(m.at());
                    closed += ingestion.closeFinishedSessions();
                    lastStop = m.at();
                }
                // The live check runs hourly; in a replay it runs when the amendment is out.
                if (AMENDED.equals(m.what())) amendments.checkForAmendments();
                if (m.what().startsWith(RULING_PREFIX)) {
                    rulings.rule(m.raceId(), m.session(),
                        Session.Ruling.valueOf(m.what().substring(RULING_PREFIX.length())));
                }
            }
        }
        if (!at.equals(lastStop)) {
            clock.setTo(at);
            closed += ingestion.closeFinishedSessions();
        }
        save();
        log.info("Simulated clock at {}; {} session(s) closed", at, closed);
        return state();
    }

    /** Advances one milestone every {@code seconds}; 0 stops. */
    public synchronized State setAutoAdvance(int seconds) {
        if (seconds < 0) throw new IllegalArgumentException("seconds must be 0 or more");
        stopAuto();
        if (seconds > 0) startAuto(seconds);
        save();
        return state();
    }

    private void startAuto(int seconds) {
        autoAdvanceSeconds = seconds;
        long generation = ++autoGeneration;
        autoTask = scheduler.scheduleWithFixedDelay(() -> autoStep(generation),
            Instant.now().plusSeconds(seconds), Duration.ofSeconds(seconds));
    }

    synchronized void autoStep(long generation) {
        if (generation != autoGeneration) return;   // stopped or restarted meanwhile
        try {
            advance();
        } catch (RuntimeException e) {
            log.warn("Auto-advance step failed: {}", e.getMessage(), e);
        }
    }

    private void stopAuto() {
        autoGeneration++;
        if (autoTask != null) autoTask.cancel(false);
        autoTask = null;
        autoAdvanceSeconds = 0;
    }

    private void save() {
        SimState state = stateRepository.findById(SimState.ID).orElseGet(SimState::new);
        state.setSimulatedNow(clock.instant());
        state.setAutoAdvanceSeconds(autoAdvanceSeconds);
        state.setUpdatedAt(Instant.now());
        stateRepository.save(state);
    }
}
