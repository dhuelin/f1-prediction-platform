package dev.huelin.pitwallguru.f1data;

import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import dev.huelin.pitwallguru.f1data.repository.SessionRepository;
import dev.huelin.pitwallguru.f1data.service.OpenRounds;
import dev.huelin.pitwallguru.f1data.service.SprintLocks;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class OpenRoundsTest {

    private static final Instant NOW = Instant.parse("2027-04-10T12:00:00Z");

    private final RaceRepository races = mock(RaceRepository.class);
    private final SessionRepository sessions = mock(SessionRepository.class);
    private final OpenRounds openRounds = new OpenRounds(races, new SprintLocks(sessions), Clock.fixed(NOW, ZoneOffset.UTC));

    private static Race race(int season, int round, String quali, boolean sprint) {
        Race r = new Race();
        r.setId(season + "-" + round);
        r.setSeason(season);
        r.setRound(round);
        r.setQualifyingDeadline(Instant.parse(quali));
        r.setRaceDate(Instant.parse(quali).plusSeconds(86_400));
        r.setSprintWeekend(sprint);
        return r;
    }

    @Test
    void unknownWithoutACalendar() {
        when(races.findBySeason(anyInt())).thenReturn(List.of());
        assertThat(openRounds.firstOpenRound().state()).isEqualTo(OpenRounds.State.UNKNOWN);
    }

    @Test
    void aSprintWeekendLocksAtSprintQualifying() {
        // Round 4's GP qualifying is tomorrow, but its sprint qualifying was yesterday.
        Race r4 = race(2027, 4, "2027-04-11T14:00:00Z", true);
        when(races.findBySeason(2027)).thenReturn(List.of(race(2027, 3, "2027-04-01T14:00:00Z", false), r4,
            race(2027, 5, "2027-04-20T14:00:00Z", false)));
        when(races.findBySeason(2028)).thenReturn(List.of());
        Session shootout = mock(Session.class);
        when(shootout.getScheduledAt()).thenReturn(Instant.parse("2027-04-09T15:00:00Z"));
        when(sessions.findByRaceIdAndSessionType(any(), any())).thenReturn(List.of());
        when(sessions.findByRaceIdAndSessionType(eq("2027-4"), eq(Session.SessionType.SPRINT_SHOOTOUT)))
            .thenReturn(List.of(shootout));

        OpenRounds.Result open = openRounds.firstOpenRound();
        assertThat(open.state()).isEqualTo(OpenRounds.State.OPEN);
        assertThat(open.round()).isEqualTo(5);
    }

    @Test
    void noneOpenAfterTheLastRace() {
        when(races.findBySeason(2027)).thenReturn(List.of(race(2027, 1, "2027-03-01T14:00:00Z", false)));
        when(races.findBySeason(2028)).thenReturn(List.of());
        assertThat(openRounds.firstOpenRound().state()).isEqualTo(OpenRounds.State.NONE_OPEN);
    }

    @Test
    void betweenSeasons_nextSeasonsFirstRoundIsOpen() {
        when(races.findBySeason(2027)).thenReturn(List.of(race(2027, 24, "2027-03-01T14:00:00Z", false)));
        when(races.findBySeason(2028)).thenReturn(List.of(race(2028, 1, "2028-03-10T14:00:00Z", false)));
        when(sessions.findByRaceIdAndSessionType(any(), any())).thenReturn(List.of());

        OpenRounds.Result open = openRounds.firstOpenRound();
        assertThat(open.state()).isEqualTo(OpenRounds.State.OPEN);
        assertThat(open.season()).isEqualTo(2028);
        assertThat(open.round()).isEqualTo(1);
    }
}
