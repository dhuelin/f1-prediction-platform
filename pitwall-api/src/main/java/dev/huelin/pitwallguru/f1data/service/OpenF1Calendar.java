package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.f1data.client.OpenF1Client;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaRaceDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1MeetingDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1SessionDto;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/**
 * A season's calendar from OpenF1, in the shape Jolpica would send it. Jolpica
 * publishes a season late (2027 had no rounds at the end of 2026), OpenF1 has it
 * as soon as it is official (#367). Not in a simulation, which must not reach a
 * live feed.
 */
@Component
@Profile("!sim")
public class OpenF1Calendar {

    /** Country names as Jolpica writes them, so the switch to Jolpica changes nothing. */
    private static final Map<String, String> JOLPICA_COUNTRY = Map.of(
        "United States", "USA",
        "United Kingdom", "UK",
        "United Arab Emirates", "UAE");

    private final OpenF1Client client;

    public OpenF1Calendar(OpenF1Client client) {
        this.client = client;
    }

    /** Rounds in race order; empty while OpenF1 has no races for the season. */
    public List<JolpicaRaceDto> fetch(int season) {
        List<OpenF1SessionDto> sessions = client.fetchSessions(season).stream()
            .filter(s -> s.meetingKey() != null && s.sessionName() != null && s.dateStart() != null)
            .filter(s -> !Boolean.TRUE.equals(s.cancelled()))
            .toList();
        List<Weekend> weekends = new ArrayList<>();
        for (OpenF1MeetingDto m : client.fetchMeetings(season)) {
            if (Boolean.TRUE.equals(m.cancelled())) continue;
            Instant race = start(sessions, m, "Race");
            if (race != null) weekends.add(new Weekend(m, race));   // a test has no race
        }
        weekends.sort(Comparator.comparing(Weekend::race));

        List<JolpicaRaceDto> rounds = new ArrayList<>();
        for (Weekend w : weekends) {
            OpenF1MeetingDto m = w.meeting();
            JolpicaRaceDto.SprintInfo race = info(w.race());
            rounds.add(new JolpicaRaceDto(
                String.valueOf(rounds.size() + 1),
                m.meetingName(),
                new JolpicaRaceDto.Circuit(m.circuitShortName(), new JolpicaRaceDto.Circuit.Location(
                    m.location(), JOLPICA_COUNTRY.getOrDefault(m.countryName(), m.countryName()))),
                race.date(), race.time(),
                info(start(sessions, m, "Sprint")),
                info(start(sessions, m, "Qualifying")),
                info(start(sessions, m, "Sprint Qualifying")),
                null));
        }
        return rounds;
    }

    private record Weekend(OpenF1MeetingDto meeting, Instant race) {}

    private static Instant start(List<OpenF1SessionDto> sessions, OpenF1MeetingDto meeting, String name) {
        return sessions.stream()
            .filter(s -> s.meetingKey().equals(meeting.meetingKey()) && name.equals(s.sessionName()))
            .map(s -> OffsetDateTime.parse(s.dateStart()).toInstant())
            .findFirst().orElse(null);
    }

    /** "2027-03-14T15:00:00Z" as Jolpica's date and time. */
    private static JolpicaRaceDto.SprintInfo info(Instant at) {
        if (at == null) return null;
        String[] parts = at.toString().split("T");
        return new JolpicaRaceDto.SprintInfo(parts[0], parts[1]);
    }
}
