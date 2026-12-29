package dev.huelin.pitwallguru.integration.f1data;

import dev.huelin.pitwallguru.common.events.RaceResultFinalEvent;
import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.model.RaceResult;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.client.F1Feed;
import dev.huelin.pitwallguru.f1data.model.Driver;
import dev.huelin.pitwallguru.f1data.repository.DriverRepository;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import dev.huelin.pitwallguru.f1data.repository.RaceResultRepository;
import dev.huelin.pitwallguru.f1data.service.DriverStandings;
import dev.huelin.pitwallguru.f1data.repository.SessionRepository;
import dev.huelin.pitwallguru.f1data.service.LiveSessionService;
import dev.huelin.pitwallguru.f1data.service.Seasons;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * The prediction and scoring domains' view of the F1 data domain.
 *
 * Was an HTTP client for f1-data-service while that ran as its own process.
 * It now calls the same code in-process; the method contracts are unchanged,
 * including failing open: a problem reading F1 data must not block a
 * prediction submission or abandon a scoring run.
 */
@Component
public class F1DataClient {

    private static final Logger log = LoggerFactory.getLogger(F1DataClient.class);

    private final RaceRepository raceRepository;
    private final LiveSessionService liveSessionService;
    private final SessionRepository sessionRepository;
    private final RaceResultRepository raceResultRepository;
    private final DriverRepository driverRepository;
    private final F1Feed feed;
    private final Seasons seasons;

    public F1DataClient(RaceRepository raceRepository, LiveSessionService liveSessionService,
                        SessionRepository sessionRepository, RaceResultRepository raceResultRepository,
                        DriverRepository driverRepository, F1Feed feed, Seasons seasons) {
        this.seasons = seasons;
        this.feed = feed;
        this.raceRepository = raceRepository;
        this.raceResultRepository = raceResultRepository;
        this.driverRepository = driverRepository;
        this.sessionRepository = sessionRepository;
        this.liveSessionService = liveSessionService;
    }

    /**
     * When predictions for a session close: RACE at the start of qualifying,
     * SPRINT at the start of sprint qualifying (on 2024+ sprint weekends the
     * sprint runs before Grand Prix qualifying). Falls back to the qualifying
     * deadline when a race has no sprint-qualifying session. Null when unknown
     * or unreadable (fail open, like getQualifyingDeadline).
     */
    public Instant getPredictionDeadline(String raceId, String sessionType) {
        if ("SPRINT".equals(sessionType)) {
            Instant shootout = sprintQualifyingStart(raceId);
            if (shootout != null) return shootout;
        }
        return getQualifyingDeadline(raceId);
    }

    /** Start of sprint qualifying, or null when the race has none or F1 data cannot be read. */
    private Instant sprintQualifyingStart(String raceId) {
        try {
            return sessionRepository
                .findByRaceIdAndSessionType(raceId, Session.SessionType.SPRINT_SHOOTOUT).stream()
                .map(Session::getScheduledAt)
                .min(Instant::compareTo)
                .orElse(null);
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for sprint deadline, using qualifying. raceId={}", raceId, e);
            return null;
        }
    }

    /**
     * Returns the qualifying deadline for the race, or null if the race is unknown
     * or cannot be read (fail open: the caller allows the submission / scores
     * everything).
     */
    public Instant getQualifyingDeadline(String raceId) {
        try {
            return raceRepository.findById(raceId).map(Race::getQualifyingDeadline).orElse(null);
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for deadline check, failing open. raceId={}", raceId, e);
            return null;
        }
    }

    /**
     * The owner's ruling on a race or sprint (#192): NORMAL, HALF_POINTS or
     * CANCELLED. NORMAL when unknown or unreadable (fail open: score in full).
     */
    public Session.Ruling getRuling(String raceId, String sessionType) {
        try {
            return sessionRepository.findByRaceIdAndSessionType(raceId, Session.SessionType.valueOf(sessionType))
                .stream().map(Session::getRuling).findFirst().orElse(Session.Ruling.NORMAL);
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for ruling, scoring in full. raceId={}", raceId, e);
            return Session.Ruling.NORMAL;
        }
    }

    /** A finished race or sprint as it is stored now, ready to score. */
    public record FinishedSession(UUID id, int resultsVersion,
                                  List<RaceResultFinalEvent.DriverResult> results,
                                  String fastestLapDriver, int safetyCars) {}

    /** A race session by race id, race name and type ("RACE" or "SPRINT"). */
    public record SessionRef(String raceId, String raceName, String sessionType) {
        private static SessionRef of(Session s) {
            return new SessionRef(s.getRace().getId(), s.getRace().getRaceName(), s.getSessionType().name());
        }
    }

    /**
     * The stored results of a race or sprint that is over; empty while it isn't.
     * Unlike most methods here it throws when F1 data cannot be read: scoring must
     * then be tried again, not run on nothing.
     */
    @Transactional(readOnly = true)
    public Optional<FinishedSession> finishedSession(String raceId, String sessionType) {
        Session.SessionType type = Session.SessionType.valueOf(sessionType);
        // The version is read before the results, so results that change in between are scored again.
        return sessionRepository.findByRaceIdAndSessionType(raceId, type).stream()
            .filter(Session::isCompleted)
            .findFirst()
            .map(s -> {
                String fastestLap = null;
                List<RaceResultFinalEvent.DriverResult> results = new ArrayList<>();
                for (RaceResult r : raceResultRepository.findByRaceIdAndSessionType(raceId, type)) {
                    if (r.isFastestLap()) fastestLap = r.getDriverCode();
                    results.add(new RaceResultFinalEvent.DriverResult(r.getDriverCode(),
                        r.getFinishPosition() != null ? r.getFinishPosition() : 0,
                        RaceResultFinalEvent.DriverStatus.valueOf(r.getStatus().name())));
                }
                return new FinishedSession(s.getId(), s.getResultsVersion(), results, fastestLap,
                    s.safetyCarsOrUnknown());
            });
    }

    /**
     * What a scoring run needs to know beyond the results: when picks closed, the owner's
     * ruling, when the session was over (null when not known) and whether it was scored before.
     */
    public record ScoringTerms(Instant deadline, Session.Ruling ruling, Instant completedAt, boolean scoredBefore) {}

    /**
     * The same answers as getPredictionDeadline and getRuling, but it throws when F1
     * data cannot be read: a wrong guess here would be marked as scored for good.
     */
    @Transactional(readOnly = true)
    public ScoringTerms scoringTerms(String raceId, String sessionType) {
        Instant deadline = null;
        if ("SPRINT".equals(sessionType)) {
            deadline = sessionRepository.findByRaceIdAndSessionType(raceId, Session.SessionType.SPRINT_SHOOTOUT)
                .stream().map(Session::getScheduledAt).min(Instant::compareTo).orElse(null);
        }
        if (deadline == null) {
            deadline = raceRepository.findById(raceId).map(Race::getQualifyingDeadline).orElse(null);
        }
        Session session = sessionRepository
            .findByRaceIdAndSessionType(raceId, Session.SessionType.valueOf(sessionType)).stream()
            .findFirst().orElse(null);
        if (session == null) return new ScoringTerms(deadline, Session.Ruling.NORMAL, null, false);
        return new ScoringTerms(deadline, session.getRuling(), session.getCompletedAt(), session.getScoredVersion() > 0);
    }

    /** Records that these results are scored in every league. */
    public void markScored(FinishedSession session) {
        sessionRepository.markScored(session.id(), session.resultsVersion());
    }

    /** Races and sprints that are over but not completely scored, oldest first. */
    public List<SessionRef> unscoredSessions() {
        return sessionRepository.findUnscored().stream().map(SessionRef::of).toList();
    }

    /** Races and sprints that started in this period and have no complete scores, with or without results. */
    public List<SessionRef> sessionsWithoutScores(Instant from, Instant to) {
        return sessionRepository.findWithoutScores(from, to).stream().map(SessionRef::of).toList();
    }

    /** Grands Prix that start in this period, without cancelled ones. */
    public List<SessionRef> racesStartingBetween(Instant from, Instant to) {
        return sessionRepository.findStarting(Session.SessionType.RACE, from, to).stream()
            .filter(s -> s.getRuling() != Session.Ruling.CANCELLED)
            .map(SessionRef::of).toList();
    }

    /** A Grand Prix and when it starts. */
    public record RaceStart(String raceId, String raceName, Instant startsAt) {}

    /** Grands Prix that start in this period, without cancelled ones, earliest first. */
    public List<RaceStart> raceStartsBetween(Instant from, Instant to) {
        return sessionRepository.findStarting(Session.SessionType.RACE, from, to).stream()
            .filter(s -> s.getRuling() != Session.Ruling.CANCELLED)
            .map(s -> new RaceStart(s.getRace().getId(), s.getRace().getRaceName(), s.getScheduledAt()))
            .sorted(Comparator.comparing(RaceStart::startsAt))
            .toList();
    }

    /** "Bahrain Grand Prix"; empty when the race is unknown or cannot be read. */
    public Optional<String> raceName(String raceId) {
        try {
            return raceRepository.findById(raceId).map(Race::getRaceName);
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for the race name. raceId={}", raceId, e);
            return Optional.empty();
        }
    }

    /** Codes of the classified drivers in finishing order; empty without a result or when F1 data cannot be read. */
    public List<String> classifiedDrivers(String raceId, String sessionType) {
        try {
            return raceResultRepository.findByRaceIdAndSessionType(raceId, Session.SessionType.valueOf(sessionType)).stream()
                .filter(r -> r.getStatus() == RaceResult.DriverStatus.CLASSIFIED && r.getFinishPosition() != null)
                .sorted(Comparator.comparingInt(RaceResult::getFinishPosition))
                .map(RaceResult::getDriverCode)
                .toList();
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for the result. raceId={}", raceId, e);
            return List.of();
        }
    }

    /** A race or sprint ("RACE" or "SPRINT") of a race id. */
    public record SessionKey(String raceId, String sessionType) {}

    /**
     * Finishing position by driver code for every session of the season that has a
     * result; only classified drivers. Empty when F1 data cannot be read.
     */
    public Map<SessionKey, Map<String, Integer>> finishPositions(int season) {
        try {
            Map<SessionKey, Map<String, Integer>> sessions = new HashMap<>();
            for (RaceResult r : raceResultRepository.findByRace_Season(season)) {
                Map<String, Integer> finish = sessions.computeIfAbsent(
                    new SessionKey(r.getRace().getId(), r.getSessionType().name()), k -> new HashMap<>());
                if (r.getStatus() == RaceResult.DriverStatus.CLASSIFIED && r.getFinishPosition() != null) {
                    finish.put(r.getDriverCode(), r.getFinishPosition());
                }
            }
            return sessions;
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for the {} results", season, e);
            return Map.of();
        }
    }

    /**
     * Prediction deadlines (RACE, and SPRINT on sprint weekends) that fall
     * between from and to, inclusive. A sprint without a sprint-qualifying
     * session is left out: its deadline would be the RACE one. Empty when F1
     * data cannot be read.
     */
    public List<PredictionDeadline> predictionDeadlinesBetween(Instant from, Instant to) {
        List<PredictionDeadline> deadlines = new ArrayList<>();
        try {
            // Deadlines are at most a few days before the race (sprint qualifying on Friday).
            for (Race race : raceRepository.findByRaceDateBetween(from, to.plus(Duration.ofDays(7)))) {
                addIfBetween(deadlines, race, "RACE", race.getQualifyingDeadline(), from, to);
                if (race.isSprintWeekend()) {
                    addIfBetween(deadlines, race, "SPRINT", sprintQualifyingStart(race.getId()), from, to);
                }
            }
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for upcoming deadlines", e);
        }
        return deadlines;
    }

    private static void addIfBetween(List<PredictionDeadline> out, Race race, String sessionType,
                                     Instant deadline, Instant from, Instant to) {
        if (deadline != null && !deadline.isBefore(from) && !deadline.isAfter(to)) {
            out.add(new PredictionDeadline(race.getId(), race.getRaceName(), sessionType, deadline));
        }
    }

    /**
     * Returns the current live driver positions, sorted by position ascending.
     * Returns an empty list when no session is active or OpenF1 cannot be reached.
     */
    public List<LivePositionData> getLivePositions() {
        try {
            return liveSessionService.currentDriverPositions().stream()
                .map(p -> new LivePositionData(p.driverNumber(), p.driverCode(), p.position()))
                .toList();
        } catch (RuntimeException e) {
            log.warn("Live positions unavailable, projected score skipped", e);
            return Collections.emptyList();
        }
    }

    /**
     * Final order of both championships, by driver code and constructor name, and
     * the last race (its id and round, whose league rules apply).
     */
    public record SeasonFinal(String lastRaceId, int lastRound, List<String> drivers, List<String> constructors) {}

    /**
     * The season's championship order once its last race has a result (or was
     * cancelled); empty before that or when F1 data cannot be read. The official
     * tables once they include the last round; until then computed from stored
     * results like /f1/standings (penalties applied outside the results missing).
     * Scoring runs again daily, so the official order replaces the computed one.
     */
    public Optional<SeasonFinal> seasonFinal(int season) {
        try {
            Optional<Race> last = lastRaceIfOver(season);
            if (last.isEmpty()) return Optional.empty();
            String lastId = last.get().getId();
            int lastRound = last.get().getRound();

            Optional<F1Feed.Standings> official = officialStandings(season);
            if (official.isPresent() && official.get().round() >= lastRound) {
                return Optional.of(new SeasonFinal(lastId, lastRound,
                    official.get().drivers().stream().map(F1Feed.DriverTeam::code).toList(),
                    official.get().constructors()));
            }

            List<DriverStandings.Row> drivers = DriverStandings.compute(raceResultRepository.findByRace_Season(season));
            Map<String, String> teams = new HashMap<>();
            for (Driver d : driverRepository.findBySeason(season)) {
                if (d.getCode() != null) teams.put(d.getCode(), d.getConstructorName());
            }
            return Optional.of(new SeasonFinal(lastId, last.get().getRound(),
                drivers.stream().map(DriverStandings.Row::driverCode).toList(),
                DriverStandings.constructors(drivers, teams).stream()
                    .map(DriverStandings.ConstructorRow::constructor).toList()));
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for season {} standings, season picks not scored yet", season, e);
            return Optional.empty();
        }
    }

    private Optional<F1Feed.Standings> officialStandings(int season) {
        try {
            return feed.fetchStandings(season);
        } catch (RuntimeException e) {
            log.warn("Official {} standings unavailable, using stored results: {}", season, e.getMessage());
            return Optional.empty();
        }
    }

    /** True once the season's last race has a result or was cancelled, or the next season has taken over; false when unknown. */
    public boolean isSeasonOver(int season) {
        try {
            return lastRaceIfOver(season).isPresent() || seasons.current() > season;
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for season {}", season, e);
            return false;
        }
    }

    private Optional<Race> lastRaceIfOver(int season) {
        Optional<Race> last = raceRepository.findBySeason(season).stream()
            .max(Comparator.comparingInt(Race::getRound));
        if (last.isEmpty()) return Optional.empty();
        String lastId = last.get().getId();
        boolean over = !raceResultRepository.findByRaceIdAndSessionType(lastId, Session.SessionType.RACE).isEmpty()
            || getRuling(lastId, "RACE") == Session.Ruling.CANCELLED;
        return over ? last : Optional.empty();
    }

    /** A driver to choose from in season picks. */
    public record DriverOption(String code, String name, String team) {}

    /** The drivers to choose from, and the season whose line-up they are. */
    public record Lineup(int season, List<DriverOption> drivers) {}

    /**
     * The season's drivers by number, filled up with last season's while the new
     * line-up isn't complete (the feed lists it once the season has started);
     * empty when F1 data cannot be read.
     */
    public Lineup seasonDrivers(int season) {
        try {
            List<Driver> drivers = seasons.lineup(season);
            int from = drivers.stream().allMatch(d -> d.getSeason() < season) ? season - 1 : season;
            return new Lineup(from, drivers.stream()
                .filter(d -> d.getCode() != null)
                .sorted(Comparator.comparingInt(d -> d.getDriverNumber() != null ? d.getDriverNumber() : 99))
                .map(d -> new DriverOption(d.getCode(), d.getFirstName() + " " + d.getLastName(), d.getConstructorName()))
                .toList());
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for the {} drivers", season, e);
            return new Lineup(season, List.of());
        }
    }

    /**
     * The earliest qualifying (or race) time of the season: the lock for season
     * picks when the opener itself can't be read. Null when the season has no
     * races yet or F1 data cannot be read.
     */
    public Instant firstSessionOfSeason(int season) {
        try {
            return raceRepository.findBySeason(season).stream()
                .map(r -> r.getQualifyingDeadline() != null ? r.getQualifyingDeadline() : r.getRaceDate())
                .filter(java.util.Objects::nonNull)
                .min(Instant::compareTo)
                .orElse(null);
        } catch (RuntimeException e) {
            log.warn("F1 data unavailable for the {} calendar", season, e);
            return null;
        }
    }
}
