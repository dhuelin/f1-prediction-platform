package com.f1predict.sim;

import com.f1predict.f1data.model.Session;
import com.f1predict.f1data.service.ResultIngestionService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.scheduling.TaskScheduler;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SimulationServiceTest {

    static ReplaySeason season;

    @Mock ResultIngestionService ingestion;
    @Mock SimStateRepository stateRepository;
    @Mock TaskScheduler scheduler;

    SimulationClock clock;
    SimulationService service;

    @BeforeAll
    static void load() {
        season = ReplaySeason.load(2026, new ObjectMapper());
    }

    @BeforeEach
    void setUp() {
        clock = new SimulationClock(Clock.systemUTC(), season.defaultStart());
        service = new SimulationService(clock, season, ingestion, stateRepository, scheduler);
        lenient().when(stateRepository.findById(SimState.ID)).thenReturn(Optional.empty());
    }

    @Test
    void milestones_coverEverySessionInOrder() {
        List<SimulationService.Milestone> all = SimulationService.milestones(season);
        assertThat(all).isSortedAccordingTo((a, b) -> a.at().compareTo(b.at()));
        // Every round: qualifying and race start + results; sprint weekends add the sprint
        // (start + results) and sprint qualifying (start + close).
        long sprintWeekends = season.races().stream().filter(r -> r.isSprintWeekend()).count();
        assertThat(all).hasSize((int) (season.races().size() * 4 + sprintWeekends * 4));
        assertThat(all.get(0).raceId()).isEqualTo("2026-01");
        assertThat(all.get(0).session()).isEqualTo(Session.SessionType.QUALIFYING);
    }

    @Test
    void advance_movesToTheNextMilestone_closesSessions_andSaves() {
        SimulationService.Milestone first = service.state().next();

        SimulationService.State after = service.advance();

        assertThat(clock.instant()).isAfterOrEqualTo(first.at());
        assertThat(after.next().at()).isAfter(first.at());
        verify(ingestion).closeFinishedSessions();
        ArgumentCaptor<SimState> saved = ArgumentCaptor.forClass(SimState.class);
        verify(stateRepository).save(saved.capture());
        assertThat(saved.getValue().getSimulatedNow()).isAfterOrEqualTo(first.at());
    }

    @Test
    void advance_afterTheLastMilestone_stops() {
        clock.setTo(Instant.parse("2027-01-01T00:00:00Z"));
        SimulationService.State state = service.advance();
        assertThat(state.next()).isNull();
        assertThat(state.remainingMilestones()).isZero();
        verifyNoInteractions(ingestion);
    }

    @Test
    void resume_restartsAutoAdvance() {
        SimState saved = new SimState();
        saved.setSimulatedNow(Instant.parse("2026-06-01T10:00:00Z"));
        saved.setAutoAdvanceSeconds(300);
        when(stateRepository.findById(SimState.ID)).thenReturn(Optional.of(saved));

        service.resume();

        verify(scheduler).scheduleWithFixedDelay(any(Runnable.class), any(Instant.class), any());
        assertThat(service.state().autoAdvanceSeconds()).isEqualTo(300);
    }

    @Test
    void moveTo_stopsAtEveryMilestoneOnTheWay() {
        Instant target = Instant.parse("2026-04-01T00:00:00Z");
        long between = SimulationService.milestones(season).stream()
            .filter(m -> m.at().isAfter(clock.instant()) && !m.at().isAfter(target))
            .map(SimulationService.Milestone::at).distinct().count();

        service.moveTo(target);

        assertThat(between).isGreaterThan(8);
        verify(ingestion, times((int) between + 1)).closeFinishedSessions();
        assertThat(clock.instant()).isAfterOrEqualTo(target);
    }

    @Test
    void moveTo_refusesToGoBack() {
        assertThatThrownBy(() -> service.moveTo(clock.instant().minusSeconds(3600)))
            .isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(ingestion);
    }

    @Test
    void autoStep_fromAStoppedRun_doesNothing() {
        @SuppressWarnings("unchecked")
        java.util.concurrent.ScheduledFuture<Object> task = mock(java.util.concurrent.ScheduledFuture.class);
        ArgumentCaptor<Runnable> run = ArgumentCaptor.forClass(Runnable.class);
        doReturn(task).when(scheduler).scheduleWithFixedDelay(run.capture(), any(Instant.class), any());
        service.setAutoAdvance(60);
        service.setAutoAdvance(0);
        Instant before = clock.instant();

        run.getValue().run();   // a run that fired just before the stop

        verifyNoInteractions(ingestion);
        assertThat(clock.instant()).isBefore(before.plusSeconds(5));
    }

    @Test
    void autoAdvance_schedulesAndStops() {
        @SuppressWarnings("unchecked")
        java.util.concurrent.ScheduledFuture<Object> task = mock(java.util.concurrent.ScheduledFuture.class);
        doReturn(task).when(scheduler).scheduleWithFixedDelay(any(Runnable.class), any(Instant.class), any());

        assertThat(service.setAutoAdvance(600).autoAdvanceSeconds()).isEqualTo(600);
        assertThat(service.setAutoAdvance(0).autoAdvanceSeconds()).isZero();
        verify(task).cancel(false);
    }
}
