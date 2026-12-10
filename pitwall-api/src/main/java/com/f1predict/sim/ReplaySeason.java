package com.f1predict.sim;

import com.f1predict.f1data.dto.jolpica.JolpicaDriverDto;
import com.f1predict.f1data.dto.jolpica.JolpicaRaceDto;
import com.f1predict.f1data.dto.jolpica.JolpicaResultDto;
import com.f1predict.f1data.model.Session;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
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
 * stored at classpath:sim/&lt;season&gt;.json in Jolpica's own shape.
 *
 * @param results round number to session ("qualifying", "sprint", "race") to results
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ReplaySeason(
    int season,
    List<JolpicaRaceDto> races,
    List<JolpicaDriverDto> drivers,
    Map<String, Map<String, List<JolpicaResultDto>>> results
) {

    public static ReplaySeason load(int season, ObjectMapper mapper) {
        var resource = new ClassPathResource("sim/" + season + ".json");
        if (!resource.exists()) {
            throw new IllegalStateException("No recorded season at classpath:sim/" + season + ".json; "
                + "record one with tools/sim/record_season.py");
        }
        try (InputStream in = resource.getInputStream()) {
            return mapper.readValue(in, ReplaySeason.class);
        } catch (IOException e) {
            throw new UncheckedIOException("Unreadable recorded season " + season, e);
        }
    }

    public List<JolpicaResultDto> resultsOf(int round, Session.SessionType type) {
        String key = switch (type) {
            case QUALIFYING -> "qualifying";
            case SPRINT -> "sprint";
            case RACE -> "race";
            case SPRINT_SHOOTOUT -> null;
        };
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
