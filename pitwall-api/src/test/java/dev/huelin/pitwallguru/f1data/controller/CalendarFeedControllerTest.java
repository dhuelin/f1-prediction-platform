package dev.huelin.pitwallguru.f1data.controller;

import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.repository.DriverRepository;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import dev.huelin.pitwallguru.f1data.repository.SessionRepository;
import dev.huelin.pitwallguru.f1data.service.Seasons;
import dev.huelin.pitwallguru.f1data.service.SprintLocks;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** The calendar with every lock time (#394). */
class CalendarFeedControllerTest {

    private final Clock clock = Clock.fixed(Instant.parse("2027-01-10T12:00:00Z"), ZoneOffset.UTC);
    private final RaceRepository races = mock(RaceRepository.class);
    private final SessionRepository sessions = mock(SessionRepository.class);
    private final CalendarFeedController controller = new CalendarFeedController(races, new SprintLocks(sessions),
        new Seasons(races, mock(DriverRepository.class), clock), clock, "https://app.pitwall.guru");

    private static Race race(int round, String name, String qualifying, boolean sprint) {
        Race race = new Race();
        race.setId("2027-%02d".formatted(round));
        race.setSeason(2027);
        race.setRound(round);
        race.setRaceName(name);
        race.setQualifyingDeadline(qualifying == null ? null : Instant.parse(qualifying));
        race.setRaceDate(Instant.parse("2027-10-24T19:00:00Z"));
        race.setSprintWeekend(sprint);
        return race;
    }

    private String feed(Race... season) {
        when(races.findBySeason(2027)).thenReturn(List.of(season));
        return new String(controller.feed().getBody(), StandardCharsets.UTF_8);
    }

    private static String unfolded(String ics) {
        return ics.replace("\r\n ", "");
    }

    @Test
    void aSprintWeekendHasBothLocks() {
        Session sprintQualifying = new Session();
        sprintQualifying.setScheduledAt(Instant.parse("2027-03-12T15:30:00Z"));
        when(sessions.findByRaceIdAndSessionType("2027-01", Session.SessionType.SPRINT_SHOOTOUT))
            .thenReturn(List.of(sprintQualifying));

        String ics = unfolded(feed(race(1, "Bahrain Grand Prix", "2027-03-13T16:00:00Z", true)));

        assertThat(ics).startsWith("BEGIN:VCALENDAR\r\n").endsWith("END:VCALENDAR\r\n")
            .contains("DTSTART:20270312T153000Z\r\n", "SUMMARY:Sprint predictions lock: Bahrain Grand Prix\r\n",
                "URL:https://app.pitwall.guru/predict/2027-01?session=sprint\r\n",
                "DTSTART:20270313T160000Z\r\n", "SUMMARY:Predictions lock: Bahrain Grand Prix\r\n");
    }

    @Test
    void aSprintWithoutItsOwnTimeSharesTheEntry() {
        String ics = unfolded(feed(race(2, "China", "2027-03-20T07:00:00Z", true)));
        assertThat(ics).containsOnlyOnce("BEGIN:VEVENT").contains("SUMMARY:Sprint and Grand Prix predictions lock: China\r\n");
    }

    @Test
    void aRaceWithoutATimeIsLeftOut() {
        assertThat(feed(race(3, "Japan", null, false))).doesNotContain("VEVENT");
    }

    @Test
    void longAndForeignNamesStayValid() {
        String name = "Formula Grande Prêmio de São Paulo, Autódromo José Carlos Pace; Interlagos";
        String ics = feed(race(20, name, "2027-10-23T18:00:00Z", false));

        assertThat(ics.split("\r\n")).allSatisfy(line ->
            assertThat(line.getBytes(StandardCharsets.UTF_8).length).isLessThanOrEqualTo(75));
        assertThat(unfolded(ics)).contains("São Paulo\\, Autódromo José Carlos Pace\\; Interlagos\r\n");
    }
}
