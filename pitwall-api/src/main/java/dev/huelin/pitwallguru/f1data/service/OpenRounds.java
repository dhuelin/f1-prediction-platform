package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Stream;

/**
 * The first round whose predictions haven't locked yet, this season or the
 * next. League rule changes may only start there, so races already predicted
 * keep the rules they were predicted under (#221).
 */
@Component
public class OpenRounds {

    private final RaceRepository raceRepository;
    private final SprintLocks sprintLocks;
    private final Clock clock;

    public OpenRounds(RaceRepository raceRepository, SprintLocks sprintLocks, Clock clock) {
        this.raceRepository = raceRepository;
        this.sprintLocks = sprintLocks;
        this.clock = clock;
    }

    public enum State { UNKNOWN, OPEN, NONE_OPEN }

    /** season is 0 unless OPEN. */
    public record Result(State state, int season, int round) {}

    /**
     * UNKNOWN when no calendar is loaded at all (callers fail open), NONE_OPEN
     * when every known race has locked, else OPEN with the round.
     */
    public Result firstOpenRound() {
        int season = LocalDate.now(clock).getYear();
        Instant now = clock.instant();
        List<Race> races = Stream.concat(
                raceRepository.findBySeason(season).stream(),
                raceRepository.findBySeason(season + 1).stream())
            .sorted(Comparator.comparingInt(Race::getSeason).thenComparingInt(Race::getRound))
            .toList();
        if (races.isEmpty()) return new Result(State.UNKNOWN, 0, 0);
        Optional<Race> open = races.stream()
            .filter(r -> {
                Instant lock = Stream.of(sprintLocks.lockOf(r), r.getQualifyingDeadline(), r.getRaceDate())
                    .filter(Objects::nonNull).min(Instant::compareTo).orElse(null);
                return lock == null || lock.isAfter(now);
            })
            .findFirst();
        return open.map(r -> new Result(State.OPEN, r.getSeason(), r.getRound()))
            .orElseGet(() -> new Result(State.NONE_OPEN, 0, 0));
    }
}
