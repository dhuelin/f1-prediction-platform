package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.common.events.RaceResultFinalEvent;
import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import dev.huelin.pitwallguru.f1data.client.F1Feed;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaResultDto;
import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.model.RaceResult;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.publisher.F1EventPublisher;
import dev.huelin.pitwallguru.f1data.repository.RaceResultRepository;
import dev.huelin.pitwallguru.f1data.repository.SessionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.PlatformTransactionManager;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.OptionalInt;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ResultIngestionServiceTest {

    static final Instant NOW = Instant.parse("2026-03-08T08:00:00Z");

    @Mock F1Feed feed;
    @Mock SessionRepository sessionRepository;
    @Mock RaceResultRepository raceResultRepository;
    @Mock F1EventPublisher eventPublisher;
    @Mock PlatformTransactionManager transactionManager;

    ResultIngestionService service;
    Race race;
    List<RaceResult> stored = new ArrayList<>();
    /** What OpenF1 says about safety cars. */
    OptionalInt safetyCars = OptionalInt.of(2);

    @BeforeEach
    void setUp() {
        service = new ResultIngestionService(feed, (season, type, at) -> safetyCars, sessionRepository, raceResultRepository,
            eventPublisher, transactionManager, Clock.fixed(NOW, ZoneOffset.UTC));
        race = new Race();
        race.setId("2026-01");
        race.setSeason(2026);
        race.setRound(1);
    }

    private Session due(Session.SessionType type, Duration ago) {
        Session s = new Session();
        s.setId(UUID.randomUUID());
        s.setRace(race);
        s.setSessionType(type);
        s.setScheduledAt(NOW.minus(ago));
        when(sessionRepository.findByCompletedFalseAndScheduledAtBetweenOrderByScheduledAtAsc(any(), any()))
            .thenReturn(List.of(s));
        // Only read when the session is closed.
        lenient().when(sessionRepository.findById(s.getId())).thenReturn(Optional.of(s));
        return s;
    }

    private void storeSaved() {
        when(raceResultRepository.save(any(RaceResult.class))).thenAnswer(inv -> {
            stored.add(inv.getArgument(0));
            return inv.getArgument(0);
        });
        when(raceResultRepository.findByRaceIdAndSessionType(eq("2026-01"), any()))
            .thenAnswer(inv -> List.copyOf(stored));
    }

    private static JolpicaResultDto result(String pos, String code, String status, boolean fastest) {
        return new JolpicaResultDto(pos, new JolpicaResultDto.Driver(code), status,
            fastest ? new JolpicaResultDto.FastestLap("1") : null);
    }

    @Test
    void race_withResults_isStoredCompletedAndScored() {
        Session session = due(Session.SessionType.RACE, Duration.ofHours(3));
        storeSaved();
        when(feed.fetchSessionResults(2026, 1, Session.SessionType.RACE)).thenReturn(List.of(
            result("1", "RUS", "Finished", false),
            result("2", "ANT", "Lapped", true),
            result("3", "LEC", "Retired", false)));

        assertThat(service.closeFinishedSessions()).isEqualTo(1);

        assertThat(stored).hasSize(3);
        assertThat(stored.get(1).getStatus()).isEqualTo(RaceResult.DriverStatus.CLASSIFIED);
        assertThat(stored.get(2).getStatus()).isEqualTo(RaceResult.DriverStatus.DNF);
        assertThat(session.isCompleted()).isTrue();
        assertThat(session.getCompletedAt()).isEqualTo(NOW);

        ArgumentCaptor<SessionCompleteEvent> complete = ArgumentCaptor.forClass(SessionCompleteEvent.class);
        verify(eventPublisher).publishSessionComplete(complete.capture());
        assertThat(complete.getValue().sessionType()).isEqualTo(SessionCompleteEvent.SessionType.RACE);
        assertThat(complete.getValue().round()).isEqualTo(1);

        ArgumentCaptor<RaceResultFinalEvent> fin = ArgumentCaptor.forClass(RaceResultFinalEvent.class);
        verify(eventPublisher).publishRaceResultFinal(fin.capture());
        assertThat(fin.getValue().raceId()).isEqualTo("2026-01");
        assertThat(fin.getValue().results()).extracting(RaceResultFinalEvent.DriverResult::driverCode)
            .containsExactly("RUS", "ANT", "LEC");
        assertThat(fin.getValue().fastestLapDriver()).isEqualTo("ANT");
        assertThat(fin.getValue().safetyCarsDeployed()).isEqualTo(2);
        assertThat(session.getSafetyCars()).isEqualTo(2);
    }

    @Test
    void aSessionThatWasGivenUpOn_canBeClosedByTheOwner() {
        Session session = new Session();
        session.setId(UUID.randomUUID());
        session.setRace(race);
        session.setSessionType(Session.SessionType.RACE);
        session.setScheduledAt(NOW.minus(Duration.ofDays(10)));
        when(sessionRepository.findByRaceIdAndSessionType("2026-01", Session.SessionType.RACE)).thenReturn(List.of(session));
        when(sessionRepository.findById(session.getId())).thenReturn(Optional.of(session));
        storeSaved();
        when(feed.fetchSessionResults(2026, 1, Session.SessionType.RACE))
            .thenReturn(List.of(result("1", "RUS", "Finished", false)));

        assertThat(service.closeLate("2026-01", Session.SessionType.RACE)).isTrue();
        assertThat(service.closeLate("2026-01", Session.SessionType.RACE)).isFalse();   // closed once

        assertThat(session.isCompleted()).isTrue();
        verify(eventPublisher).publishRaceResultFinal(any());
    }

    @Test
    void race_withoutASafetyCarCountYet_waits() {
        safetyCars = OptionalInt.empty();
        Session session = due(Session.SessionType.RACE, Duration.ofHours(3));
        when(feed.fetchSessionResults(2026, 1, Session.SessionType.RACE)).thenReturn(List.of(
            result("1", "RUS", "Finished", false)));

        assertThat(service.closeFinishedSessions()).isZero();
        assertThat(session.isCompleted()).isFalse();
        verifyNoInteractions(eventPublisher);
    }

    @Test
    void race_stillWithoutASafetyCarCount_closesWithItUnknown() {
        safetyCars = OptionalInt.empty();
        Session session = due(Session.SessionType.RACE, Duration.ofHours(9));
        storeSaved();
        when(feed.fetchSessionResults(2026, 1, Session.SessionType.RACE)).thenReturn(List.of(
            result("1", "RUS", "Finished", false)));

        assertThat(service.closeFinishedSessions()).isEqualTo(1);
        assertThat(session.getSafetyCars()).isNull();
        ArgumentCaptor<RaceResultFinalEvent> fin = ArgumentCaptor.forClass(RaceResultFinalEvent.class);
        verify(eventPublisher).publishRaceResultFinal(fin.capture());
        assertThat(fin.getValue().safetyCarsDeployed()).isEqualTo(RaceResultFinalEvent.SAFETY_CARS_UNKNOWN);
    }

    @Test
    void session_withoutResultsYet_staysOpen() {
        Session session = due(Session.SessionType.RACE, Duration.ofHours(1));
        when(feed.fetchSessionResults(2026, 1, Session.SessionType.RACE)).thenReturn(List.of());

        assertThat(service.closeFinishedSessions()).isZero();

        assertThat(session.isCompleted()).isFalse();
        verifyNoInteractions(eventPublisher);
    }

    @Test
    void qualifying_locksButIsNotScored() {
        Session session = due(Session.SessionType.QUALIFYING, Duration.ofHours(2));
        storeSaved();
        when(feed.fetchSessionResults(2026, 1, Session.SessionType.QUALIFYING))
            .thenReturn(List.of(result("1", "RUS", null, false)));

        service.closeFinishedSessions();

        assertThat(session.isCompleted()).isTrue();
        assertThat(stored.get(0).getStatus()).isEqualTo(RaceResult.DriverStatus.CLASSIFIED);
        verify(eventPublisher).publishSessionComplete(any());
        verify(eventPublisher, never()).publishRaceResultFinal(any());
    }

    @Test
    void sprintShootout_closesOnTime_withoutResults() {
        Session session = due(Session.SessionType.SPRINT_SHOOTOUT, Duration.ofMinutes(100));
        when(raceResultRepository.findByRaceIdAndSessionType(any(), any())).thenReturn(List.of());

        assertThat(service.closeFinishedSessions()).isEqualTo(1);

        assertThat(session.isCompleted()).isTrue();
        verify(feed, never()).fetchSessionResults(anyInt(), anyInt(), any());
        ArgumentCaptor<SessionCompleteEvent> complete = ArgumentCaptor.forClass(SessionCompleteEvent.class);
        verify(eventPublisher).publishSessionComplete(complete.capture());
        assertThat(complete.getValue().sessionType()).isEqualTo(SessionCompleteEvent.SessionType.SPRINT_SHOOTOUT);
    }

    @Test
    void sprintShootout_staysOpenWhileRunning() {
        Session session = due(Session.SessionType.SPRINT_SHOOTOUT, Duration.ofMinutes(50));

        service.closeFinishedSessions();

        assertThat(session.isCompleted()).isFalse();
        verifyNoInteractions(eventPublisher);
    }
}
