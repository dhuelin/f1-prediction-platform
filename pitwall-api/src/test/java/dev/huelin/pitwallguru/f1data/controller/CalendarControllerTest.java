package dev.huelin.pitwallguru.f1data.controller;

import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.repository.DriverRepository;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import dev.huelin.pitwallguru.f1data.repository.SessionRepository;
import dev.huelin.pitwallguru.f1data.service.Seasons;
import dev.huelin.pitwallguru.f1data.service.SprintLocks;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** The session times the weekend schedule on Home is built from (#356). */
class CalendarControllerTest {

    private static final Instant NOW = Instant.parse("2027-03-10T12:00:00Z");

    private final RaceRepository races = mock(RaceRepository.class);
    private final SessionRepository sessions = mock(SessionRepository.class);
    private final CalendarController controller =
        new CalendarController(races, Clock.fixed(NOW, ZoneOffset.UTC), new SprintLocks(sessions),
            new Seasons(races, mock(DriverRepository.class), Clock.fixed(NOW, ZoneOffset.UTC)));

    private CalendarController.RaceResponse weekend(boolean sprint) {
        Race race = new Race();
        race.setId("2027-02");
        race.setSeason(2027);
        race.setRound(2);
        race.setQualifyingDeadline(Instant.parse("2027-03-20T07:00:00Z"));
        race.setRaceDate(Instant.parse("2027-03-21T07:00:00Z"));
        race.setSprintWeekend(sprint);
        when(races.findBySeason(2027)).thenReturn(List.of(race));
        return controller.getCurrentCalendar().races().get(0);
    }

    private void session(Session.SessionType type, String at) {
        Session session = new Session();
        session.setSessionType(type);
        session.setScheduledAt(Instant.parse(at));
        when(sessions.findByRaceIdAndSessionType("2027-02", type)).thenReturn(List.of(session));
    }

    @Test
    void aSprintWeekendCarriesSprintQualifyingAndTheSprint() {
        session(Session.SessionType.SPRINT_SHOOTOUT, "2027-03-19T07:30:00Z");
        session(Session.SessionType.SPRINT, "2027-03-20T03:00:00Z");

        CalendarController.RaceResponse race = weekend(true);

        assertThat(race.sprintLockDateTime()).isEqualTo("2027-03-19T07:30:00Z");
        assertThat(race.sprintDateTime()).isEqualTo("2027-03-20T03:00:00Z");
    }

    @Test
    void aSprintWithoutKnownSessionsLocksAtQualifyingAndHasNoStart() {
        CalendarController.RaceResponse race = weekend(true);

        assertThat(race.sprintLockDateTime()).isEqualTo("2027-03-20T07:00:00Z");
        assertThat(race.sprintDateTime()).isNull();
    }

    @Test
    void aNormalWeekendHasNoSprintTimes() {
        CalendarController.RaceResponse race = weekend(false);

        assertThat(race.sprintLockDateTime()).isNull();
        assertThat(race.sprintDateTime()).isNull();
    }
}
