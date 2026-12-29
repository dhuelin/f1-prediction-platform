package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.common.events.ResultAmendedEvent;
import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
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
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.NoSuchElementException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SessionRulingServiceTest {

    @Mock SessionRepository sessionRepository;
    @Mock RaceResultRepository raceResultRepository;
    @Mock F1EventPublisher eventPublisher;
    @Mock PlatformTransactionManager transactionManager;

    SessionRulingService service;
    Session race;

    @BeforeEach
    void setUp() {
        service = new SessionRulingService(sessionRepository, raceResultRepository, eventPublisher,
            transactionManager, Clock.fixed(Instant.parse("2026-07-26T16:00:00Z"), ZoneOffset.UTC));
        race = new Session();
        race.setSessionType(Session.SessionType.RACE);
        lenient().when(sessionRepository.findByRaceIdAndSessionType("2026-14", Session.SessionType.RACE))
            .thenReturn(List.of(race));
    }

    private static RaceResult row(String code, int position) {
        RaceResult r = new RaceResult();
        r.setDriverCode(code);
        r.setFinishPosition(position);
        r.setStatus(RaceResult.DriverStatus.CLASSIFIED);
        return r;
    }

    @Test
    void halfPoints_afterResults_rescoresWithTheWholeClassification() {
        race.setCompleted(true);
        when(raceResultRepository.findByRaceIdAndSessionType("2026-14", Session.SessionType.RACE))
            .thenReturn(List.of(row("PIA", 1), row("NOR", 2)));

        var outcome = service.rule("2026-14", Session.SessionType.RACE, Session.Ruling.HALF_POINTS);

        assertThat(outcome.rescored()).isTrue();
        assertThat(race.getRuling()).isEqualTo(Session.Ruling.HALF_POINTS);
        verify(sessionRepository).updateRuling(race.getId(), Session.Ruling.HALF_POINTS);
        ArgumentCaptor<ResultAmendedEvent> event = ArgumentCaptor.forClass(ResultAmendedEvent.class);
        verify(eventPublisher).publishResultAmended(event.capture());
        assertThat(event.getValue().amendedResults()).hasSize(2);
        assertThat(event.getValue().amendmentReason()).isEqualTo("RULING_HALF_POINTS");
        assertThat(event.getValue().sessionType()).isEqualTo(SessionCompleteEvent.SessionType.RACE);
    }

    @Test
    void halfPoints_beforeResults_waitsForThem() {
        when(raceResultRepository.findByRaceIdAndSessionType(any(), any())).thenReturn(List.of());

        var outcome = service.rule("2026-14", Session.SessionType.RACE, Session.Ruling.HALF_POINTS);

        assertThat(outcome.rescored()).isFalse();
        assertThat(race.isCompleted()).isFalse();
        verify(eventPublisher, never()).publishResultAmended(any());
    }

    @Test
    void cancelled_closesTheSession_andScoresItWithNoResults() {
        when(raceResultRepository.findByRaceIdAndSessionType(any(), any())).thenReturn(List.of());

        service.rule("2026-14", Session.SessionType.RACE, Session.Ruling.CANCELLED);

        assertThat(race.isCompleted()).isTrue();
        ArgumentCaptor<ResultAmendedEvent> event = ArgumentCaptor.forClass(ResultAmendedEvent.class);
        verify(eventPublisher).publishResultAmended(event.capture());
        assertThat(event.getValue().amendedResults()).isEmpty();
    }

    @Test
    void uncancelled_beforeResults_reopensTheSession() {
        race.setRuling(Session.Ruling.CANCELLED);
        race.setCompleted(true);
        when(raceResultRepository.findByRaceIdAndSessionType(any(), any())).thenReturn(List.of());

        service.rule("2026-14", Session.SessionType.RACE, Session.Ruling.NORMAL);

        assertThat(race.isCompleted()).isFalse();
        verify(eventPublisher, never()).publishResultAmended(any());
    }

    @Test
    void sameRulingAgain_changesNothing() {
        race.setRuling(Session.Ruling.HALF_POINTS);
        when(raceResultRepository.findByRaceIdAndSessionType(any(), any())).thenReturn(List.of(row("PIA", 1)));

        service.rule("2026-14", Session.SessionType.RACE, Session.Ruling.HALF_POINTS);

        verify(eventPublisher, never()).publishResultAmended(any());
    }

    @Test
    void qualifying_cannotBeRuled_andUnknownSessionsAreRefused() {
        assertThatThrownBy(() -> service.rule("2026-14", Session.SessionType.QUALIFYING, Session.Ruling.CANCELLED))
            .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.rule("2026-99", Session.SessionType.RACE, Session.Ruling.CANCELLED))
            .isInstanceOf(NoSuchElementException.class);
    }
}
