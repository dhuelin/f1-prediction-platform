package com.f1predict.sim;

import com.f1predict.f1data.dto.jolpica.JolpicaRaceDto;
import com.f1predict.f1data.model.Session;
import com.f1predict.f1data.service.ResultIngestionService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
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

    public record State(Instant now, int season, Milestone next, int autoAdvanceSeconds, int remainingMilestones) {}

    private final SimulationClock clock;
    private final ReplaySeason season;
    private final ResultIngestionService ingestion;
    private final SimStateRepository stateRepository;
    private final TaskScheduler scheduler;
    private final List<Milestone> milestones;

    private ScheduledFuture<?> autoTask;
    private int autoAdvanceSeconds;

    public SimulationService(SimulationClock clock, ReplaySeason season, ResultIngestionService ingestion,
                             SimStateRepository stateRepository,
                             @Qualifier("taskScheduler") TaskScheduler scheduler) {
        this.clock = clock;
        this.season = season;
        this.ingestion = ingestion;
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
                if (type != Session.SessionType.SPRINT_SHOOTOUT) {
                    out.add(new Milestone(start.plus(ReplayF1Feed.publicationDelay(type)).plusSeconds(60),
                        raceId, race.raceName(), type, "results"));
                }
            }
        }
        out.sort(Comparator.comparing(Milestone::at));
        return List.copyOf(out);
    }

    /** Runs before the startup calendar sync (F1DataPoller), so a resumed replay keeps its season. */
    @EventListener(ApplicationReadyEvent.class)
    @Order(0)
    public synchronized void resume() {
        stateRepository.findById(SimState.ID).ifPresent(saved -> {
            clock.setTo(saved.getSimulatedNow());
            log.info("Season simulation resumed at {}", saved.getSimulatedNow());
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

    /** Sets the clock to any moment (also backwards, to replay a stretch) and closes what has finished. */
    public synchronized State moveTo(Instant at) {
        clock.setTo(at);
        int closed = ingestion.closeFinishedSessions();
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
        autoTask = scheduler.scheduleWithFixedDelay(() -> {
            try {
                advance();
            } catch (RuntimeException e) {
                log.warn("Auto-advance step failed: {}", e.getMessage(), e);
            }
        }, Instant.now().plusSeconds(seconds), Duration.ofSeconds(seconds));
    }

    private void stopAuto() {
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
