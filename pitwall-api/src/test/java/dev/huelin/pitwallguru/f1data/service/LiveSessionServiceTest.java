package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.f1data.client.F1ApiException;
import dev.huelin.pitwallguru.f1data.client.OpenF1Client;
import dev.huelin.pitwallguru.f1data.controller.LiveController;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1LapDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1PositionDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1RaceControlDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1SessionDto;
import dev.huelin.pitwallguru.f1data.model.Driver;
import dev.huelin.pitwallguru.f1data.repository.SessionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** Only the poller calls OpenF1; requests read what it stored (#377). */
class LiveSessionServiceTest {

    private static final int KEY = 9001;

    private final OpenF1Client openF1 = mock(OpenF1Client.class);
    private final SimpMessagingTemplate messaging = mock(SimpMessagingTemplate.class);
    private final SessionRepository sessions = mock(SessionRepository.class);
    private final Seasons seasons = mock(Seasons.class);
    private final MovableClock clock = new MovableClock(Instant.parse("2027-03-14T15:20:00Z"));
    private final LiveSessionService service = new LiveSessionService(openF1, messaging, sessions, seasons, clock);
    private final LiveController controller = new LiveController(service);

    @BeforeEach
    void raceIsRunning() {
        Driver ver = driver(1, "VER");
        Driver nor = driver(4, "NOR");
        when(seasons.lineup(2027)).thenReturn(List.of(ver, nor));
        when(sessions.findActiveRaceIdByType(any(), any(), any())).thenReturn(Optional.of("BAHRAIN_2027"));
        when(openF1.fetchSessions(2027)).thenReturn(List.of(
            session(8000, "Qualifying", "2027-03-13T16:00:00+00:00"),
            session(KEY, "Race", "2027-03-14T15:00:00+00:00")));
        when(openF1.fetchLivePositions(KEY)).thenReturn(List.of(position(1, 1), position(4, 2), position(1, 2), position(4, 1)));
        when(openF1.fetchRaceControlMessages(KEY)).thenReturn(List.of(message("SAFETY CAR DEPLOYED")));
        when(openF1.fetchLaps(KEY)).thenReturn(List.of(lap(1, null), lap(1, 95.5), lap(4, 94.2), lap(1, 94.9)));
    }

    @Test
    void aHundredRequestsCauseNoOpenF1Call() {
        service.pollLivePositions();
        clearInvocations(openF1);

        for (int i = 0; i < 100; i++) {
            assertThat(String.valueOf((Object) controller.getCurrentPositions())).contains("NOR", "VER");
            assertThat(String.valueOf((Object) controller.getRaceState())).contains("scCount=1");
        }

        verifyNoInteractions(openF1);
    }

    @Test
    void requestsWithNothingLiveCauseNoOpenF1Call() {
        for (int i = 0; i < 100; i++) {
            assertThat(service.currentDriverPositions()).isEmpty();
            assertThat(service.currentRaceState()).isEqualTo(LiveSessionService.RaceState.NONE);
        }
        verifyNoInteractions(openF1);
    }

    @Test
    void latestPositionPerDriver_andFastestLapFromTheLapTimes() {
        service.pollLivePositions();

        assertThat(service.currentDriverPositions()).extracting(p -> p.driverCode() + p.position())
            .containsExactly("NOR1", "VER2");
        assertThat(service.currentRaceState()).isEqualTo(new LiveSessionService.RaceState(1, 0, "NOR", 94.2));
        verify(messaging).convertAndSend(eq("/topic/live/race/BAHRAIN_2027"), any(Object.class));
    }

    @Test
    void lapsAndRaceControlAreAskedForLessOftenThanPositions() {
        for (int i = 0; i < 12; i++) {
            service.pollLivePositions();
            clock.advance(Duration.ofSeconds(5));
        }

        verify(openF1, times(12)).fetchLivePositions(KEY);
        verify(openF1, times(4)).fetchLaps(KEY);
        verify(openF1, times(4)).fetchRaceControlMessages(KEY);
        verify(openF1, times(1)).fetchSessions(anyInt());
    }

    @Test
    void failedPollsKeepTheLastDataForTwoMinutes() {
        service.pollLivePositions();
        doThrow(new F1ApiException("down", null)).when(openF1).fetchLivePositions(KEY);
        doThrow(new F1ApiException("down", null)).when(openF1).fetchLaps(KEY);
        doReturn(List.of(message("SAFETY CAR DEPLOYED"), message("SAFETY CAR DEPLOYED"))).when(openF1).fetchRaceControlMessages(KEY);

        clock.advance(Duration.ofSeconds(60));
        service.pollLivePositions();
        assertThat(service.currentDriverPositions()).hasSize(2);
        assertThat(service.currentRaceState()).isEqualTo(new LiveSessionService.RaceState(2, 0, "NOR", 94.2));

        // The apps show the age of the data, not of their request.
        assertThat(service.currentPositionsAt()).isEqualTo(Instant.parse("2027-03-14T15:20:00Z"));

        clock.advance(Duration.ofSeconds(61));
        assertThat(service.currentPositionsAt()).isNull();
        assertThat(service.currentDriverPositions()).isEmpty();
        assertThat(service.currentRaceState()).isEqualTo(LiveSessionService.RaceState.NONE);
    }

    @Test
    void noSessionIsRememberedForAShortWhile() {
        doReturn(List.of()).when(openF1).fetchSessions(2027);
        for (int i = 0; i < 6; i++) {
            service.pollLivePositions();
            clock.advance(Duration.ofSeconds(5));
        }
        verify(openF1, times(1)).fetchSessions(2027);

        doReturn(List.of(session(KEY, "Race", "2027-03-14T15:00:00+00:00"))).when(openF1).fetchSessions(2027);
        service.pollLivePositions();
        assertThat(service.currentDriverPositions()).hasSize(2);
    }

    @Test
    void aFailedSessionLookupKeepsTheRunningSession_butNotLastWeeks() {
        service.pollLivePositions();
        doThrow(new F1ApiException("down", null)).when(openF1).fetchSessions(2027);
        clock.advance(Duration.ofMinutes(6));
        service.pollLivePositions();
        assertThat(service.currentDriverPositions()).hasSize(2);

        clearInvocations(openF1);
        clock.advance(Duration.ofDays(7));
        service.pollLivePositions();
        verify(openF1, times(0)).fetchLivePositions(anyInt());
    }

    @Test
    void qualifyingShowsNoSafetyCars() {
        service.pollLivePositions();
        doReturn(List.of(session(9002, "Qualifying", "2027-03-14T15:30:00+00:00"))).when(openF1).fetchSessions(2027);
        doReturn(List.of(position(1, 1))).when(openF1).fetchLivePositions(9002);

        service.pollQualifyingState();

        assertThat(service.currentDriverPositions()).hasSize(1);
        assertThat(service.currentRaceState()).isEqualTo(LiveSessionService.RaceState.NONE);
    }

    private static Driver driver(int number, String code) {
        Driver d = mock(Driver.class);
        when(d.getDriverNumber()).thenReturn(number);
        when(d.getCode()).thenReturn(code);
        return d;
    }

    private static OpenF1SessionDto session(int key, String type, String start) {
        return new OpenF1SessionDto(key, type, type, start, 2027);
    }

    private static OpenF1PositionDto position(int driver, int position) {
        return new OpenF1PositionDto(driver, position, null);
    }

    private static OpenF1RaceControlDto message(String text) {
        return new OpenF1RaceControlDto("SafetyCar", null, text, null);
    }

    private static OpenF1LapDto lap(int driver, Double seconds) {
        return new OpenF1LapDto(driver, seconds);
    }

    private static final class MovableClock extends Clock {
        private Instant now;
        MovableClock(Instant now) { this.now = now; }
        void advance(Duration d) { now = now.plus(d); }
        @Override public Instant instant() { return now; }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
    }
}
