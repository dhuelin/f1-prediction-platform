package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.common.events.RaceResultFinalEvent;
import dev.huelin.pitwallguru.common.events.ResultAmendedEvent;
import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import dev.huelin.pitwallguru.f1data.client.F1ApiException;
import dev.huelin.pitwallguru.f1data.client.F1Feed;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaResultDto;
import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.model.RaceResult;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.publisher.F1EventPublisher;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import dev.huelin.pitwallguru.f1data.repository.RaceResultRepository;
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
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ResultAmendmentServiceTest {

    private static final Instant NOW = Instant.parse("2026-03-08T12:00:00Z");

    @Mock private F1Feed feed;
    @Mock private RaceRepository raceRepository;
    @Mock private RaceResultRepository raceResultRepository;
    @Mock private dev.huelin.pitwallguru.f1data.repository.SessionRepository sessionRepository;
    @Mock private F1EventPublisher eventPublisher;
    @Mock private PlatformTransactionManager transactionManager;

    private ResultAmendmentService service;

    @BeforeEach
    void setUp() {
        service = new ResultAmendmentService(feed, raceRepository, raceResultRepository, sessionRepository, eventPublisher,
            Clock.fixed(NOW, ZoneOffset.UTC), transactionManager);
        lenient().when(feed.fetchSessionResults(anyInt(), anyInt(), any())).thenReturn(List.of());
    }

    private static Race race(String id, int round) {
        Race race = new Race();
        race.setId(id);
        race.setSeason(2026);
        race.setRound(round);
        race.setRaceDate(NOW.minusSeconds(3600));
        return race;
    }

    private static RaceResult stored(String code, int position, boolean fastestLap) {
        RaceResult row = new RaceResult();
        row.setDriverCode(code);
        row.setFinishPosition(position);
        row.setStatus(RaceResult.DriverStatus.CLASSIFIED);
        row.setSessionType(Session.SessionType.RACE);
        row.setFastestLap(fastestLap);
        return row;
    }

    private static JolpicaResultDto feedRow(String code, int position, String positionText, boolean fastestLap) {
        return new JolpicaResultDto(String.valueOf(position), new JolpicaResultDto.Driver(code), "Finished",
            fastestLap ? new JolpicaResultDto.FastestLap("1") : null, positionText);
    }

    private ResultAmendedEvent published() {
        ArgumentCaptor<ResultAmendedEvent> captor = ArgumentCaptor.forClass(ResultAmendedEvent.class);
        verify(eventPublisher).publishResultAmended(captor.capture());
        return captor.getValue();
    }

    @Test
    void timePenalty_republishesTheWholeClassification() {
        when(raceRepository.findByRaceDateBetween(any(), any())).thenReturn(List.of(race("2026-01", 1)));
        when(raceResultRepository.findByRaceIdAndSessionType("2026-01", Session.SessionType.RACE))
            .thenReturn(new ArrayList<>(List.of(stored("RUS", 1, false), stored("ANT", 2, true), stored("LEC", 3, false))));
        // ANT gets a penalty and drops behind LEC, who moves up.
        when(feed.fetchSessionResults(2026, 1, Session.SessionType.RACE)).thenReturn(List.of(
            feedRow("RUS", 1, "1", false), feedRow("LEC", 2, "2", false), feedRow("ANT", 3, "3", true)));

        assertThat(service.checkForAmendments()).isEqualTo(1);

        ResultAmendedEvent event = published();
        assertThat(event.raceId()).isEqualTo("2026-01");
        assertThat(event.sessionType()).isEqualTo(SessionCompleteEvent.SessionType.RACE);
        assertThat(event.amendmentReason()).isEqualTo("POST_RACE_TIME_PENALTY");
        assertThat(event.fastestLapDriver()).isEqualTo("ANT");
        assertThat(event.amendedResults()).extracting(RaceResultFinalEvent.DriverResult::driverCode)
            .containsExactlyInAnyOrder("RUS", "ANT", "LEC");
        assertThat(event.amendedResults()).filteredOn(r -> r.driverCode().equals("LEC"))
            .extracting(RaceResultFinalEvent.DriverResult::finishPosition).containsExactly(2);
    }

    @Test
    void disqualification_isReportedAsDsq() {
        when(raceRepository.findByRaceDateBetween(any(), any())).thenReturn(List.of(race("2026-01", 1)));
        when(raceResultRepository.findByRaceIdAndSessionType("2026-01", Session.SessionType.RACE))
            .thenReturn(List.of(stored("RUS", 1, false), stored("ANT", 2, false)));
        when(feed.fetchSessionResults(2026, 1, Session.SessionType.RACE)).thenReturn(List.of(
            feedRow("ANT", 1, "1", false), feedRow("RUS", 2, "D", false)));

        service.checkForAmendments();

        ResultAmendedEvent event = published();
        assertThat(event.amendmentReason()).isEqualTo("POST_RACE_DSQ");
        assertThat(event.amendedResults()).filteredOn(r -> r.driverCode().equals("RUS"))
            .extracting(RaceResultFinalEvent.DriverResult::status)
            .containsExactly(RaceResultFinalEvent.DriverStatus.DSQ);
    }

    @Test
    void driversMissingFromTheFirstResults_areAdded() {
        when(raceRepository.findById("2026-01")).thenReturn(java.util.Optional.of(race("2026-01", 1)));
        List<RaceResult> first = new ArrayList<>();
        List<JolpicaResultDto> full = new ArrayList<>();
        for (int i = 1; i <= 20; i++) {
            if (i <= 15) first.add(stored("D" + i, i, false));
            full.add(feedRow("D" + i, i, i == 20 ? "R" : String.valueOf(i), i == 16));
        }
        full.add(new JolpicaResultDto("21", null, "Finished", null, "21"));   // unusable, not a failure
        when(raceResultRepository.findByRaceIdAndSessionType("2026-01", Session.SessionType.RACE)).thenReturn(first);
        when(feed.fetchSessionResults(2026, 1, Session.SessionType.RACE)).thenReturn(full);

        assertThat(service.recheck("2026-01", Session.SessionType.RACE)).isTrue();

        ResultAmendedEvent event = published();
        assertThat(event.amendmentReason()).isEqualTo("RESULTS_COMPLETED");
        assertThat(event.fastestLapDriver()).isEqualTo("D16");
        assertThat(event.amendedResults()).hasSize(20)
            .contains(new RaceResultFinalEvent.DriverResult("D20", 20, RaceResultFinalEvent.DriverStatus.DNF));
        verify(raceResultRepository, times(5)).save(any());
    }

    @Test
    void aCorrectedDriverCode_replacesTheOldRow_butAShortListRemovesNobody() {
        when(raceRepository.findById("2026-01")).thenReturn(java.util.Optional.of(race("2026-01", 1)));
        when(raceResultRepository.findByRaceIdAndSessionType("2026-01", Session.SessionType.RACE))
            .thenReturn(List.of(stored("RUS", 1, false), stored("XXX", 2, false), stored("LEC", 3, false)));
        when(feed.fetchSessionResults(2026, 1, Session.SessionType.RACE))
            .thenReturn(List.of(feedRow("RUS", 1, "1", false)))
            .thenReturn(List.of(feedRow("RUS", 1, "1", false), feedRow("ANT", 2, "2", false), feedRow("LEC", 3, "3", false)));

        assertThat(service.recheck("2026-01", Session.SessionType.RACE)).isFalse();
        assertThat(service.recheck("2026-01", Session.SessionType.RACE)).isTrue();

        assertThat(published().amendedResults()).extracting(RaceResultFinalEvent.DriverResult::driverCode)
            .containsExactlyInAnyOrder("RUS", "ANT", "LEC");
    }

    @Test
    void sprintAmendments_areCheckedToo() {
        when(raceRepository.findByRaceDateBetween(any(), any())).thenReturn(List.of(race("2026-02", 2)));
        when(raceResultRepository.findByRaceIdAndSessionType("2026-02", Session.SessionType.SPRINT))
            .thenReturn(List.of(stored("NOR", 1, false), stored("PIA", 2, false)));
        when(feed.fetchSessionResults(2026, 2, Session.SessionType.SPRINT)).thenReturn(List.of(
            feedRow("PIA", 1, "1", false), feedRow("NOR", 2, "2", false)));

        service.checkForAmendments();

        assertThat(published().sessionType()).isEqualTo(SessionCompleteEvent.SessionType.SPRINT);
    }

    @Test
    void fastestLapCorrection_isAnAmendment() {
        when(raceRepository.findByRaceDateBetween(any(), any())).thenReturn(List.of(race("2026-01", 1)));
        when(raceResultRepository.findByRaceIdAndSessionType("2026-01", Session.SessionType.RACE))
            .thenReturn(List.of(stored("RUS", 1, true), stored("ANT", 2, false)));
        when(feed.fetchSessionResults(2026, 1, Session.SessionType.RACE)).thenReturn(List.of(
            feedRow("RUS", 1, "1", false), feedRow("ANT", 2, "2", true)));

        service.checkForAmendments();

        ResultAmendedEvent event = published();
        assertThat(event.amendmentReason()).isEqualTo("FASTEST_LAP_AMENDED");
        assertThat(event.fastestLapDriver()).isEqualTo("ANT");
    }

    @Test
    void nothingChanged_publishesNothing() {
        when(raceRepository.findByRaceDateBetween(any(), any())).thenReturn(List.of(race("2026-01", 1)));
        when(raceResultRepository.findByRaceIdAndSessionType("2026-01", Session.SessionType.RACE))
            .thenReturn(List.of(stored("RUS", 1, false)));
        when(feed.fetchSessionResults(2026, 1, Session.SessionType.RACE))
            .thenReturn(List.of(feedRow("RUS", 1, "1", false)));

        assertThat(service.checkForAmendments()).isZero();
        verify(eventPublisher, never()).publishResultAmended(any());
        verify(raceResultRepository, never()).save(any());
    }

    @Test
    void feedFailure_onOneRace_doesNotStopTheOthers() {
        when(raceRepository.findByRaceDateBetween(any(), any()))
            .thenReturn(List.of(race("2026-01", 1), race("2026-02", 2)));
        when(feed.fetchSessionResults(eq(2026), eq(1), any())).thenThrow(new F1ApiException("down", null));
        when(raceResultRepository.findByRaceIdAndSessionType("2026-02", Session.SessionType.RACE))
            .thenReturn(List.of(stored("RUS", 1, false), stored("ANT", 2, false)));
        when(feed.fetchSessionResults(2026, 2, Session.SessionType.RACE)).thenReturn(List.of(
            feedRow("ANT", 1, "1", false), feedRow("RUS", 2, "2", false)));

        service.checkForAmendments();

        assertThat(published().raceId()).isEqualTo("2026-02");
    }
}
