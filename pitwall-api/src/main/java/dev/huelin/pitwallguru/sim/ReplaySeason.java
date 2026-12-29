package dev.huelin.pitwallguru.sim;

import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaDriverDto;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaRaceDto;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaResultDto;
import dev.huelin.pitwallguru.f1data.model.Session;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import tools.jackson.databind.ObjectMapper;
import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * A finished season as recorded from Jolpica by tools/sim/record_season.py,
 * stored at classpath:sim/&lt;season&gt;.json in Jolpica's own shape, plus the
 * hand-written edge cases in classpath:sim/&lt;season&gt;-edits.json (#192).
 *
 * @param results round number to session ("qualifying", "sprint", "race") to results
 * @param edits   round number to session to what happens differently from the recording
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ReplaySeason(
    int season,
    List<JolpicaRaceDto> races,
    List<JolpicaDriverDto> drivers,
    Map<String, Map<String, List<JolpicaResultDto>>> results,
    Map<String, Map<String, SessionEdit>> edits
) {

    /**
     * An edge case on top of the recording.
     *
     * @param lateMinutes       results come out this much later than usual
     * @param amendedAfterHours the stewards change the results this long after they came out...
     * @param amended           ...to these
     * @param ruling            the owner rules the session HALF_POINTS (after its results)
     *                          or CANCELLED (30 minutes after its start; it then has no results)
     * @param note              what the case is, for people reading the file
     */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record SessionEdit(Integer lateMinutes, Integer amendedAfterHours,
                              List<JolpicaResultDto> amended, Session.Ruling ruling, String note) {}

    /** How long after the trigger (start for CANCELLED, results for HALF_POINTS) the owner rules. */
    static final Duration RULING_AFTER = Duration.ofMinutes(30);

    public ReplaySeason {
        edits = edits == null ? Map.of() : edits;
    }

    public ReplaySeason(int season, List<JolpicaRaceDto> races, List<JolpicaDriverDto> drivers,
                        Map<String, Map<String, List<JolpicaResultDto>>> results) {
        this(season, races, drivers, results, null);
    }

    private record Edits(Map<String, Map<String, SessionEdit>> edits) {}

    public static ReplaySeason load(int season, ObjectMapper mapper) {
        var resource = new ClassPathResource("sim/" + season + ".json");
        if (!resource.exists()) {
            throw new IllegalStateException("No recorded season at classpath:sim/" + season + ".json; "
                + "record one with tools/sim/record_season.py");
        }
        ReplaySeason recorded;
        try (InputStream in = resource.getInputStream()) {
            recorded = mapper.readValue(in, ReplaySeason.class);
        } catch (IOException e) {
            throw new UncheckedIOException("Unreadable recorded season " + season, e);
        }
        var editsResource = new ClassPathResource("sim/" + season + "-edits.json");
        if (!editsResource.exists()) return recorded;
        try (InputStream in = editsResource.getInputStream()) {
            Edits edits = mapper.readValue(in, Edits.class);
            return new ReplaySeason(recorded.season(), recorded.races(), recorded.drivers(),
                recorded.results(), edits.edits());
        } catch (IOException e) {
            throw new UncheckedIOException("Unreadable edits for season " + season, e);
        }
    }

    /** The edge case for a session, if any. */
    public SessionEdit edit(int round, Session.SessionType type) {
        String key = sessionKey(type);
        var byRound = key == null ? null : edits.get(String.valueOf(round));
        return byRound == null ? null : byRound.get(key);
    }

    /** When a session's results come out: a realistic delay after its start, later for a late edit. */
    public Instant resultsAt(int round, Session.SessionType type) {
        Instant start = ReplayF1Feed.sessionStart(race(round), type);
        if (start == null) return null;
        SessionEdit edit = edit(round, type);
        int late = edit != null && edit.lateMinutes() != null ? edit.lateMinutes() : 0;
        return start.plus(ReplayF1Feed.publicationDelay(type)).plus(Duration.ofMinutes(late));
    }

    /** When the stewards' amendment to a session's results is published, or null if there is none. */
    public Instant amendedAt(int round, Session.SessionType type) {
        SessionEdit edit = edit(round, type);
        if (edit == null || edit.amended() == null || edit.amendedAfterHours() == null) return null;
        return resultsAt(round, type).plus(Duration.ofHours(edit.amendedAfterHours()));
    }

    /** The owner's ruling on a session in the replay, or null for none. */
    public Session.Ruling ruling(int round, Session.SessionType type) {
        SessionEdit edit = edit(round, type);
        return edit == null ? null : edit.ruling();
    }

    public boolean cancelled(int round, Session.SessionType type) {
        return ruling(round, type) == Session.Ruling.CANCELLED;
    }

    /** When the owner makes the ruling on a session, or null if there is none. */
    public Instant ruledAt(int round, Session.SessionType type) {
        Session.Ruling ruling = ruling(round, type);
        if (ruling == null || ruling == Session.Ruling.NORMAL) return null;
        Instant from = ruling == Session.Ruling.CANCELLED
            ? ReplayF1Feed.sessionStart(race(round), type) : resultsAt(round, type);
        return from.plus(RULING_AFTER);
    }

    private static String sessionKey(Session.SessionType type) {
        return switch (type) {
            case QUALIFYING -> "qualifying";
            case SPRINT -> "sprint";
            case RACE -> "race";
            case SPRINT_SHOOTOUT -> null;
        };
    }

    public List<JolpicaResultDto> resultsOf(int round, Session.SessionType type) {
        String key = sessionKey(type);
        if (key == null) return List.of();
        var byRound = results.get(String.valueOf(round));
        if (byRound == null) return List.of();
        var list = byRound.get(key);
        return list != null ? list : List.of();
    }

    public JolpicaRaceDto race(int round) {
        return races.stream()
            .filter(r -> Integer.parseInt(r.round()) == round)
            .findFirst()
            .orElse(null);
    }

    /** Monday 09:00 UTC of the week before the first race weekend: every round still ahead. */
    public Instant defaultStart() {
        JolpicaRaceDto first = races.stream()
            .min((a, b) -> Integer.compare(Integer.parseInt(a.round()), Integer.parseInt(b.round())))
            .orElseThrow(() -> new IllegalStateException("Recorded season " + season + " has no races"));
        Instant raceDay = Instant.parse(first.date() + "T09:00:00Z");
        return raceDay.minus(Duration.ofDays(13));
    }
}
