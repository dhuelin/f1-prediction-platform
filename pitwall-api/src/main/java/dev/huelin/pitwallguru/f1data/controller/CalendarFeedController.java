package dev.huelin.pitwallguru.f1data.controller;

import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import dev.huelin.pitwallguru.f1data.service.Seasons;
import dev.huelin.pitwallguru.f1data.service.SprintLocks;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.List;

/**
 * The season's lock times as a calendar to subscribe to (#394). Public, because
 * calendar apps fetch it without signing in; it holds only the race calendar.
 */
@RestController
public class CalendarFeedController {

    /** Also what EdgeFilter lets through without a token. */
    public static final String PATH = "/f1/calendar.ics";

    private static final DateTimeFormatter UTC =
        DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);
    /** RFC 5545 allows 75 bytes in a line; a longer one goes on after a line break and a space. */
    private static final int LINE_BYTES = 75;

    private final RaceRepository raceRepository;
    private final SprintLocks sprintLocks;
    private final Seasons seasons;
    private final Clock clock;
    private final String webBaseUrl;

    public CalendarFeedController(RaceRepository raceRepository, SprintLocks sprintLocks, Seasons seasons,
                                  Clock clock, @Value("${app.web-base-url}") String webBaseUrl) {
        this.raceRepository = raceRepository;
        this.sprintLocks = sprintLocks;
        this.seasons = seasons;
        this.clock = clock;
        this.webBaseUrl = webBaseUrl;
    }

    @GetMapping(PATH)
    public ResponseEntity<byte[]> feed() {
        StringBuilder ics = new StringBuilder();
        line(ics, "BEGIN:VCALENDAR");
        line(ics, "VERSION:2.0");
        line(ics, "PRODID:-//Pitwall Guru//Lock times//EN");
        line(ics, "X-WR-CALNAME:Pitwall Guru");
        // How often calendar apps look for changed times.
        line(ics, "REFRESH-INTERVAL;VALUE=DURATION:PT12H");
        line(ics, "X-PUBLISHED-TTL:PT12H");
        List<Race> races = raceRepository.findBySeason(seasons.current()).stream()
            .sorted(Comparator.comparingInt(Race::getRound)).toList();
        for (Race race : races) {
            Instant grandPrix = race.getQualifyingDeadline();
            Instant sprint = sprintLocks.lockOf(race);
            if (sprint != null && !sprint.equals(grandPrix)) {
                event(ics, race, "SPRINT", "Sprint predictions lock: " + race.getRaceName(), sprint);
            }
            if (grandPrix != null) {
                String what = grandPrix.equals(sprint) ? "Sprint and Grand Prix predictions lock: " : "Predictions lock: ";
                event(ics, race, "RACE", what + race.getRaceName(), grandPrix);
            }
        }
        line(ics, "END:VCALENDAR");
        return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_TYPE, "text/calendar; charset=utf-8")
            .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"pitwall-guru.ics\"")
            .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePublic())
            .body(ics.toString().getBytes(StandardCharsets.UTF_8));
    }

    private void event(StringBuilder ics, Race race, String session, String title, Instant lock) {
        String link = webBaseUrl + "/predict/" + race.getId() + ("SPRINT".equals(session) ? "?session=sprint" : "");
        line(ics, "BEGIN:VEVENT");
        line(ics, "UID:" + race.getId() + "-" + session + "@pitwall.guru");
        line(ics, "DTSTAMP:" + UTC.format(clock.instant()));
        // A moment without an end: nothing to attend, and it blocks no time.
        line(ics, "DTSTART:" + UTC.format(lock));
        line(ics, "TRANSP:TRANSPARENT");
        line(ics, "SUMMARY:" + text(title));
        line(ics, "DESCRIPTION:" + text("Save your picks before then: " + link));
        line(ics, "URL:" + link);
        line(ics, "BEGIN:VALARM");
        line(ics, "ACTION:DISPLAY");
        line(ics, "DESCRIPTION:" + text(title));
        line(ics, "TRIGGER:-PT2H");
        line(ics, "END:VALARM");
        line(ics, "END:VEVENT");
    }

    private static String text(String s) {
        return s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replaceAll("\\R", " ");
    }

    private static void line(StringBuilder ics, String content) {
        int bytes = 0;
        for (int i = 0; i < content.length(); ) {
            String c = Character.toString(content.codePointAt(i));
            int size = c.getBytes(StandardCharsets.UTF_8).length;
            if (bytes + size > LINE_BYTES) {
                ics.append("\r\n ");
                bytes = 1;
            }
            ics.append(c);
            bytes += size;
            i += c.length();
        }
        ics.append("\r\n");
    }
}
