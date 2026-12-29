package dev.huelin.pitwallguru.analytics.usage;

import dev.huelin.pitwallguru.auth.api.AuthDirectory;
import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.integration.f1data.F1DataClient.RaceStart;
import dev.huelin.pitwallguru.prediction.api.PredictionDirectory;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
public class RaceTotalsService {

    /** Longer than any winter break. */
    private static final Duration SEARCH = Duration.ofDays(400);

    private final F1DataClient f1;
    private final PredictionDirectory predictions;
    private final AuthDirectory accounts;
    private final UsageStore store;
    private final Clock clock;

    public RaceTotalsService(F1DataClient f1, PredictionDirectory predictions, AuthDirectory accounts,
                             UsageStore store, Clock clock) {
        this.f1 = f1;
        this.predictions = predictions;
        this.accounts = accounts;
        this.store = store;
        this.clock = clock;
    }

    public RaceTotals totals() {
        Instant now = clock.instant();
        List<RaceStart> started = f1.raceStartsBetween(now.minus(SEARCH), now);
        RaceStart latest = fromEnd(started, 1);
        RaceStart previous = fromEnd(started, 2);
        RaceStart next = f1.raceStartsBetween(now.plusMillis(1), now.plus(SEARCH)).stream().findFirst().orElse(null);

        Set<UUID> latestPeople = people(latest);
        Set<UUID> previousPeople = people(previous);
        // Coming back is about single accounts: not for those who objected (docs/DEPLOYMENT.md).
        Set<UUID> followed = new HashSet<>(previousPeople);
        followed.removeAll(store.optedOut());
        int returned = (int) followed.stream().filter(latestPeople::contains).count();

        // Sign-ups have real dates, also when the season simulation moves the app's clock.
        int newPlayers = accounts.signUpsSince(Instant.now().minus(Duration.ofDays(7))).size();
        return new RaceTotals(race(latest, latestPeople), race(previous, previousPeople), race(next, people(next)),
            returned, followed.size(), newPlayers);
    }

    private static RaceStart fromEnd(List<RaceStart> races, int n) {
        return races.size() < n ? null : races.get(races.size() - n);
    }

    /** Everyone with saved picks for the Grand Prix or its sprint. */
    private Set<UUID> people(RaceStart race) {
        if (race == null) return Set.of();
        Set<UUID> people = new HashSet<>(predictions.usersWithPrediction(race.raceId(), "RACE"));
        people.addAll(predictions.usersWithPrediction(race.raceId(), "SPRINT"));
        return people;
    }

    private static RaceTotals.Race race(RaceStart race, Set<UUID> people) {
        return race == null ? null : new RaceTotals.Race(race.raceId(), race.raceName(), race.startsAt(), people.size());
    }
}
