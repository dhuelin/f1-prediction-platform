package dev.huelin.pitwallguru.sim;

import dev.huelin.pitwallguru.f1data.client.F1Feed;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaDriverDto;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaRaceDto;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaResultDto;
import dev.huelin.pitwallguru.f1data.model.Session;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Serves a recorded season as if it were happening now: the calendar and driver
 * list are known up front, as in a real season, while each session's results
 * only appear once the simulated clock has passed the session's start plus a
 * realistic publication delay.
 */
public class ReplayF1Feed implements F1Feed {

    /** About when Jolpica has a session's results, counted from the session's start. */
    static Duration publicationDelay(Session.SessionType type) {
        return switch (type) {
            case QUALIFYING, SPRINT_SHOOTOUT -> Duration.ofMinutes(90);
            case SPRINT -> Duration.ofMinutes(75);
            case RACE -> Duration.ofHours(2).plusMinutes(30);
        };
    }

    private final ReplaySeason season;
    private final Clock clock;

    public ReplayF1Feed(ReplaySeason season, Clock clock) {
        this.season = season;
        this.clock = clock;
    }

    @Override
    public List<JolpicaRaceDto> fetchCalendar(int year) {
        return year == season.season() ? season.races() : List.of();
    }

    @Override
    public List<JolpicaDriverDto> fetchDrivers(int year) {
        return year == season.season() ? season.drivers() : List.of();
    }

    @Override
    public List<JolpicaResultDto> fetchSessionResults(int year, int round, Session.SessionType type) {
        if (year != season.season() || season.cancelled(round, type)) return List.of();
        Instant now = clock.instant();
        Instant out = season.resultsAt(round, type);
        if (out == null || now.isBefore(out)) return List.of();
        Instant amendedAt = season.amendedAt(round, type);
        if (amendedAt != null && !now.isBefore(amendedAt)) return season.edit(round, type).amended();
        return season.resultsOf(round, type);
    }

    static Instant sessionStart(JolpicaRaceDto race, Session.SessionType type) {
        if (race == null) return null;
        JolpicaRaceDto.SprintInfo when = switch (type) {
            case RACE -> new JolpicaRaceDto.SprintInfo(race.date(), race.time());
            case QUALIFYING -> race.qualifying();
            case SPRINT -> race.sprint();
            case SPRINT_SHOOTOUT -> race.sprintShootoutSession();
        };
        if (when == null || when.date() == null) return null;
        String t = when.time() == null ? "00:00:00Z" : when.time();
        if (!t.endsWith("Z")) t = t + "Z";
        return Instant.parse(when.date() + "T" + t);
    }
}
