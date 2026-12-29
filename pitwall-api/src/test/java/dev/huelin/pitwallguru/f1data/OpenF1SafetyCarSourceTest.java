package dev.huelin.pitwallguru.f1data;

import dev.huelin.pitwallguru.f1data.client.F1ApiException;
import dev.huelin.pitwallguru.f1data.client.OpenF1Client;
import dev.huelin.pitwallguru.f1data.client.OpenF1SafetyCarSource;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1RaceControlDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1SessionDto;
import dev.huelin.pitwallguru.f1data.model.Session;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.OptionalInt;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class OpenF1SafetyCarSourceTest {

    private static final Instant RACE_START = Instant.parse("2027-03-14T15:00:00Z");

    private final OpenF1Client openF1 = mock(OpenF1Client.class);
    private final OpenF1SafetyCarSource source = new OpenF1SafetyCarSource(openF1);

    private static OpenF1SessionDto session(int key, String name, String start) {
        return new OpenF1SessionDto(key, name, name, start, 2027);
    }

    @Test
    void countsTheRaceClosestToOurStart() {
        when(openF1.fetchSessions(2027)).thenReturn(List.of(
            session(1, "Sprint", "2027-03-13T15:00:00+00:00"),
            session(2, "Race", "not a date"),
            session(3, "Race", "2027-03-14T15:00:00+00:00"),
            session(4, "Race", "2027-03-21T15:00:00+00:00")));
        when(openF1.fetchRaceControlMessages(3)).thenReturn(List.of(
            new OpenF1RaceControlDto("SafetyCar", null, "SAFETY CAR DEPLOYED", null)));

        assertThat(source.count(2027, Session.SessionType.RACE, RACE_START)).isEqualTo(OptionalInt.of(1));
    }

    @Test
    void unknownWhenOpenF1HasNoSuchSession() {
        when(openF1.fetchSessions(2027)).thenReturn(List.of(session(4, "Race", "2027-03-21T15:00:00+00:00")));

        assertThat(source.count(2027, Session.SessionType.RACE, RACE_START)).isEmpty();
        verify(openF1, never()).fetchRaceControlMessages(anyInt());
    }

    @Test
    void unknownWhenOpenF1Fails() {
        when(openF1.fetchSessions(2027)).thenReturn(List.of(session(3, "Race", "2027-03-14T15:00:00+00:00")));
        when(openF1.fetchRaceControlMessages(3)).thenThrow(new F1ApiException("F1 API error: 404", null));

        assertThat(source.count(2027, Session.SessionType.RACE, RACE_START)).isEmpty();
    }
}
