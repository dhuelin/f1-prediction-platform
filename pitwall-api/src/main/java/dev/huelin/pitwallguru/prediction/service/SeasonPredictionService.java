package dev.huelin.pitwallguru.prediction.service;

import dev.huelin.pitwallguru.auth.api.UserDeletedEvent;
import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.prediction.api.SeasonPicksDirectory;
import dev.huelin.pitwallguru.prediction.dto.SeasonPicksRequest;
import dev.huelin.pitwallguru.prediction.dto.SeasonPicksResponse;
import dev.huelin.pitwallguru.prediction.model.SeasonPrediction;
import dev.huelin.pitwallguru.prediction.repository.SeasonPredictionRepository;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Stream;

/** Season-long championship picks (#216). */
@Service
public class SeasonPredictionService implements SeasonPicksDirectory {

    private final SeasonPredictionRepository repository;
    private final F1DataClient f1Data;
    private final Clock clock;

    public SeasonPredictionService(SeasonPredictionRepository repository, F1DataClient f1Data, Clock clock) {
        this.repository = repository;
        this.f1Data = f1Data;
        this.clock = clock;
    }

    /**
     * The opener's first qualifying: sprint qualifying when it is a sprint weekend,
     * so nobody picks after seeing the sprint (#412). When that can't be read, the
     * season's first qualifying or race time, so picks never stay open into the season.
     */
    @Override
    public Instant lockTime(int season) {
        return Stream.of("SPRINT", "RACE")
            .map(session -> f1Data.getPredictionDeadline(openerOf(season), session))
            .filter(Objects::nonNull)
            .min(Instant::compareTo)
            .orElseGet(() -> f1Data.firstSessionOfSeason(season));
    }

    /** Race ids are "<season>-<round>", round two digits ("2027-01"). */
    static String openerOf(int season) {
        return String.format(Locale.ROOT, "%d-%02d", season, 1);
    }

    /**
     * The season picks are about now: this year's until its last race has a
     * result, then next year's.
     */
    public int currentSeason() {
        int year = clock.instant().atZone(ZoneOffset.UTC).getYear();
        return f1Data.isSeasonOver(year) ? year + 1 : year;
    }

    @Transactional(readOnly = true)
    public SeasonPicksResponse get(UUID userId, int season) {
        return response(season, repository.findByUserIdAndSeason(userId, season).orElse(null));
    }

    private SeasonPicksResponse response(int season, SeasonPrediction p) {
        Instant lockedAt = lockTime(season);
        boolean locked = isLocked(season, lockedAt);
        F1DataClient.Lineup lineup = f1Data.seasonDrivers(season);
        List<SeasonPicksResponse.DriverOption> drivers = lineup.drivers().stream()
            .map(d -> new SeasonPicksResponse.DriverOption(d.code(), d.name(), d.team()))
            .toList();
        List<String> teams = drivers.stream()
            .map(SeasonPicksResponse.DriverOption::team)
            .filter(t -> t != null && !t.isBlank())
            .distinct()
            .sorted()
            .toList();
        return p == null
            ? new SeasonPicksResponse(season, List.of(), List.of(), lockedAt, locked, null, drivers, teams, lineup.season())
            : new SeasonPicksResponse(season, p.getDrivers(), p.getConstructors(),
                lockedAt, locked, p.getUpdatedAt(), drivers, teams, lineup.season());
    }

    @Transactional
    public SeasonPicksResponse save(UUID userId, int season, SeasonPicksRequest req) {
        Instant lockedAt = lockTime(season);
        if (isLocked(season, lockedAt)) {
            throw new IllegalStateException("Season picks are locked");
        }
        int thisYear = clock.instant().atZone(ZoneOffset.UTC).getYear();
        if (season > thisYear + 1) {
            throw new IllegalArgumentException("Season picks open in the year before the season");
        }
        List<String> drivers = req.drivers();
        List<String> constructors = req.constructors().stream().map(String::trim).toList();
        if (new HashSet<>(drivers).size() != 3 || new HashSet<>(constructors).size() != 3) {
            throw new IllegalArgumentException("Pick three different drivers and three different constructors");
        }
        // Only what the picker offers: a code or team name the final standings can match.
        List<F1DataClient.DriverOption> options = f1Data.seasonDrivers(season).drivers();
        java.util.Set<String> codes = new HashSet<>();
        java.util.Set<String> teams = new HashSet<>();
        options.forEach(o -> { codes.add(o.code()); if (o.team() != null) teams.add(o.team()); });
        if (!codes.containsAll(drivers) || !teams.containsAll(constructors)) {
            throw new IllegalArgumentException("Pick drivers and constructors from the season's line-up");
        }
        SeasonPrediction p = repository.findByUserIdAndSeason(userId, season).orElseGet(SeasonPrediction::new);
        p.setUserId(userId);
        p.setSeason(season);
        p.setDrivers(drivers);
        p.setConstructors(constructors);
        // Scoring ignores picks changed after the lock, so stamp them with the app clock.
        p.setUpdatedAt(clock.instant());
        return response(season, repository.save(p));
    }

    /**
     * Locked from the opener's first qualifying on. While that time is unknown, a past
     * season is locked and this or next season is open (fail open, like race picks).
     */
    private boolean isLocked(int season, Instant lockedAt) {
        if (lockedAt != null) return !clock.instant().isBefore(lockedAt);
        return season < clock.instant().atZone(ZoneOffset.UTC).getYear();
    }

    @Override
    @Transactional(readOnly = true)
    public List<SeasonPicks> getSeasonPicks(int season) {
        return repository.findBySeason(season).stream()
            .map(p -> new SeasonPicks(p.getUserId(), p.getDrivers(), p.getConstructors(), p.getUpdatedAt()))
            .toList();
    }

    @EventListener
    @Transactional
    public void onUserDeleted(UserDeletedEvent event) {
        repository.deleteAll(repository.findByUserId(event.userId()));
    }
}
