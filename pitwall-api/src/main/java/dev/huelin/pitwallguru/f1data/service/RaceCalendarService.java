package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.f1data.api.RaceIdsChangedEvent;
import dev.huelin.pitwallguru.f1data.client.F1ApiException;
import dev.huelin.pitwallguru.f1data.client.F1Feed;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaRaceDto;
import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import dev.huelin.pitwallguru.f1data.repository.RaceResultRepository;
import dev.huelin.pitwallguru.f1data.repository.SessionRepository;
import jakarta.persistence.EntityManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.BiPredicate;

@Service
@Transactional
public class RaceCalendarService {

    private static final Logger log = LoggerFactory.getLogger(RaceCalendarService.class);

    /** The two sources and a rescheduled race agree on the weekend, not always on the hour. */
    private static final Duration SAME_WEEKEND = Duration.ofDays(3);

    private final F1Feed feed;
    private final Optional<OpenF1Calendar> fallback;
    private final RaceRepository raceRepository;
    private final SessionRepository sessionRepository;
    private final RaceResultRepository raceResultRepository;
    private final ApplicationEventPublisher events;
    private final JdbcTemplate jdbc;
    private final EntityManager entityManager;

    public RaceCalendarService(F1Feed feed,
                                Optional<OpenF1Calendar> fallback,
                                RaceRepository raceRepository,
                                SessionRepository sessionRepository,
                                RaceResultRepository raceResultRepository,
                                ApplicationEventPublisher events,
                                JdbcTemplate jdbc,
                                EntityManager entityManager) {
        this.feed = feed;
        this.fallback = fallback;
        this.raceRepository = raceRepository;
        this.sessionRepository = sessionRepository;
        this.raceResultRepository = raceResultRepository;
        this.events = events;
        this.jdbc = jdbc;
        this.entityManager = entityManager;
    }

    public void syncCalendar(int season) {
        List<JolpicaRaceDto> rounds = feed.fetchCalendar(season);
        if (rounds.isEmpty() && fallback.isPresent()) rounds = fallback.get().fetch(season);
        if (rounds.isEmpty()) return;
        List<Race> stored = raceRepository.findBySeason(season);
        if (!stored.isEmpty() && !renumber(season, rounds, stored)) return;
        for (JolpicaRaceDto dto : rounds) {
            Race race = upsertRace(season, dto);
            upsertSessions(race, dto);
        }
    }

    private static String raceId(int season, int round) {
        return season + "-" + String.format("%02d", round);
    }

    /**
     * Predictions, scores and sessions belong to a race, not to its number (#374):
     * finds each stored race in the new calendar and moves it to its new round.
     * Predictions for a race that is gone are parked, and come back with it.
     * False when the calendar can't be trusted; nothing has changed then.
     */
    private boolean renumber(int season, List<JolpicaRaceDto> rounds, List<Race> stored) {
        Map<Race, Integer> newRound = match(rounds, stored);
        List<Race> gone = stored.stream().filter(r -> !newRound.containsKey(r)).toList();
        if (gone.size() > 3 && gone.size() * 4 > stored.size()) {
            log.warn("{} of {} races of {} are missing from the feed, keeping the stored calendar",
                gone.size(), stored.size(), season);
            return false;
        }
        for (Race r : gone) {
            if (!raceResultRepository.findByRaceId(r.getId()).isEmpty()) {
                log.error("{} ({}) has results but left the calendar, keeping the stored calendar",
                    r.getId(), r.getRaceName());
                return false;
            }
        }

        Map<String, String> ids = new LinkedHashMap<>();
        Map<Integer, Integer> roundMoves = new HashMap<>();
        newRound.forEach((race, round) -> {
            roundMoves.put(race.getRound(), round);
            if (race.getRound() != round) ids.put(race.getId(), raceId(season, round));
        });
        for (Race r : gone) ids.put(r.getId(), parkingId(season, r.getRaceName()));
        // A race new to the calendar may be one that left it earlier.
        for (JolpicaRaceDto dto : rounds) {
            int round = parseRound(dto.round());
            if (!newRound.containsValue(round)) ids.put(parkingId(season, dto.raceName()), raceId(season, round));
        }
        if (ids.isEmpty()) return true;

        List<String> moved = newRound.entrySet().stream()
            .filter(e -> e.getKey().getRound() != e.getValue())
            .map(e -> e.getKey().getRaceName() + " " + e.getKey().getRound() + " to " + e.getValue()).toList();
        if (!moved.isEmpty() || !gone.isEmpty()) {
            log.warn("The {} calendar changed. Rounds moved: {}. Races gone: {}", season, moved,
                gone.stream().map(Race::getRaceName).toList());
        }
        for (Race r : gone) {
            sessionRepository.deleteAll(sessionRepository.findByRaceId(r.getId()));
            raceRepository.delete(r);
        }
        entityManager.flush();
        // Through free ids and negative rounds first, as races swap places. Sessions and results cascade.
        newRound.forEach((race, round) -> {
            if (race.getRound() != round) {
                jdbc.update("UPDATE races SET id = ?, round = ? WHERE id = ?",
                    "tmp:" + raceId(season, round), -round, race.getId());
            }
        });
        newRound.forEach((race, round) -> {
            if (race.getRound() != round) {
                jdbc.update("UPDATE races SET id = ?, round = ? WHERE id = ?",
                    raceId(season, round), round, "tmp:" + raceId(season, round));
            }
        });
        entityManager.clear();
        events.publishEvent(new RaceIdsChangedEvent(season, ids, roundMoves));
        entityManager.flush();
        entityManager.clear();
        return true;
    }

    /** Each stored race's round in the new calendar; races that are not in it are left out. */
    private Map<Race, Integer> match(List<JolpicaRaceDto> rounds, List<Race> stored) {
        Map<Race, Integer> result = new LinkedHashMap<>();
        List<JolpicaRaceDto> open = new ArrayList<>(rounds);
        // Leftovers of an earlier renumbering repeat a race: the row with the results is the real one.
        Comparator<Pair> best = Comparator.comparing((Pair p) -> distance(p.dto(), p.race()))
            .thenComparing(p -> raceResultRepository.findByRaceId(p.race().getId()).isEmpty())
            .thenComparing(p -> parseRound(p.dto().round()) != p.race().getRound())
            .thenComparing(p -> p.race().getRound());
        List<BiPredicate<JolpicaRaceDto, Race>> rules = List.of(
            (dto, r) -> dto.circuit().circuitName().equals(r.getCircuitName()),
            // The sources name circuits differently.
            (dto, r) -> r.getRaceDate() != null && r.getCountry().equals(dto.circuit().location().country())
                && distance(dto, r).compareTo(SAME_WEEKEND) <= 0,
            (dto, r) -> dto.raceName().equals(r.getRaceName()));
        for (BiPredicate<JolpicaRaceDto, Race> same : rules) {
            List<Pair> pairs = new ArrayList<>();
            for (JolpicaRaceDto dto : open) {
                for (Race race : stored) {
                    if (!result.containsKey(race) && same.test(dto, race)) pairs.add(new Pair(dto, race));
                }
            }
            pairs.sort(best);
            for (Pair p : pairs) {
                if (result.containsKey(p.race()) || !open.contains(p.dto())) continue;
                open.remove(p.dto());
                result.put(p.race(), parseRound(p.dto().round()));
            }
        }
        return result;
    }

    private record Pair(JolpicaRaceDto dto, Race race) {}

    private Duration distance(JolpicaRaceDto dto, Race race) {
        if (race.getRaceDate() == null) return Duration.ZERO;
        return Duration.between(race.getRaceDate(), parseInstant(dto.date(), dto.time())).abs();
    }

    /** Not a "season-round" id, so no race on the calendar can take it. */
    private static String parkingId(int season, String raceName) {
        String slug = raceName.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-");
        return "gone-" + season + "-" + slug.substring(0, Math.min(30, slug.length()));
    }

    private Race upsertRace(int season, JolpicaRaceDto dto) {
        int round = parseRound(dto.round());
        String id = raceId(season, round);
        Race race = raceRepository.findBySeasonAndRound(season, round)
            .orElseGet(() -> {
                Race r = new Race();
                r.setId(id);
                return r;
            });

        race.setSeason(season);
        race.setRound(round);
        race.setRaceName(dto.raceName());
        race.setCircuitName(dto.circuit().circuitName());
        race.setCountry(dto.circuit().location().country());
        race.setCity(dto.circuit().location().locality());
        race.setRaceDate(parseInstant(dto.date(), dto.time()));
        race.setSprintWeekend(dto.isSprintWeekend());
        // Race predictions close when qualifying starts (PredictionService.checkDeadline).
        if (dto.qualifying() != null) {
            race.setQualifyingDeadline(parseInstant(dto.qualifying().date(), dto.qualifying().time()));
        }

        return raceRepository.save(race);
    }

    private int parseRound(String round) {
        try {
            return Integer.parseInt(round);
        } catch (NumberFormatException e) {
            throw new F1ApiException("Unparseable round value: " + round, e);
        }
    }

    private void upsertSessions(Race race, JolpicaRaceDto dto) {
        upsertSession(race, Session.SessionType.RACE, race.getRaceDate());

        if (dto.qualifying() != null) {
            upsertSession(race, Session.SessionType.QUALIFYING,
                parseInstant(dto.qualifying().date(), dto.qualifying().time()));
        }

        if (dto.isSprintWeekend()) {
            JolpicaRaceDto.SprintInfo sprint = dto.sprint();
            Instant sprintAt = parseInstant(sprint.date(), sprint.time());
            upsertSession(race, Session.SessionType.SPRINT, sprintAt);

            JolpicaRaceDto.SprintInfo shootout = dto.sprintShootoutSession();
            if (shootout != null) {
                upsertSession(race, Session.SessionType.SPRINT_SHOOTOUT,
                    parseInstant(shootout.date(), shootout.time()));
            }
        }
    }

    private void upsertSession(Race race, Session.SessionType type, Instant scheduledAt) {
        List<Session> existing = sessionRepository.findByRaceIdAndSessionType(race.getId(), type);
        Session session = existing.isEmpty() ? new Session() : existing.get(0);
        session.setRace(race);
        session.setSessionType(type);
        session.setScheduledAt(scheduledAt);
        sessionRepository.save(session);
    }

    private Instant parseInstant(String date, String time) {
        try {
            String t = (time == null) ? "00:00:00Z" : time;
            if (!t.endsWith("Z")) t = t + "Z";
            return Instant.parse(date + "T" + t);
        } catch (Exception e) {
            throw new F1ApiException("Failed to parse date/time: date=" + date + " time=" + time, e);
        }
    }
}
