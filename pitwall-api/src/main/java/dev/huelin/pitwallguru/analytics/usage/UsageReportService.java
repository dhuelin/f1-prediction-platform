package dev.huelin.pitwallguru.analytics.usage;

import dev.huelin.pitwallguru.auth.api.AuthDirectory;
import dev.huelin.pitwallguru.league.api.LeagueDirectory;
import dev.huelin.pitwallguru.prediction.api.PredictionDirectory;
import org.springframework.stereotype.Service;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Period;
import java.time.ZoneOffset;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class UsageReportService {

    static final int COHORT_WEEKS = 8;
    static final int RETURN_WEEKS = 4;

    private final UsageStore store;
    private final AuthDirectory accounts;
    private final PredictionDirectory predictions;
    private final LeagueDirectory leagues;

    public UsageReportService(UsageStore store, AuthDirectory accounts, PredictionDirectory predictions,
                              LeagueDirectory leagues) {
        this.store = store;
        this.accounts = accounts;
        this.predictions = predictions;
        this.leagues = leagues;
    }

    /** The last {@code days} days up to and including {@code today}. */
    public UsageReport report(LocalDate today, int days) {
        LocalDate from = today.minusDays(days - 1L);
        LocalDate firstCohort = monday(today).minusWeeks(COHORT_WEEKS - 1L);
        LocalDate earliest = from.isBefore(firstCohort) ? from : firstCohort;

        Map<UUID, LocalDate> signUps = new HashMap<>();
        Instant since = earliest.atStartOfDay(ZoneOffset.UTC).toInstant();
        accounts.signUpsSince(since).forEach((id, at) -> signUps.put(id, LocalDate.ofInstant(at, ZoneOffset.UTC)));

        // Who came back and how far they got is about single accounts: not for those who objected.
        Map<UUID, LocalDate> newAccounts = new HashMap<>(signUps);
        newAccounts.keySet().removeAll(store.optedOut());
        newAccounts.values().removeIf(day -> day.isBefore(firstCohort));
        Map<UUID, Integer> racesPredicted = predictions.countRacesPredicted(newAccounts.keySet());
        Set<UUID> inLeague = leagues.usersInOwnLeague(newAccounts.keySet());

        LocalDate trackedSince = store.firstDay();
        List<UsageStore.DailyCount> counts = store.dailySince(from);
        return new UsageReport(
            accounts.countUsers(),
            trackedSince,
            store.peopleSince(today.minusDays(6)),
            store.peopleSince(today.minusDays(27)),
            days(from, today, counts, signUps),
            features(counts),
            cohorts(firstCohort, today, trackedSince, newAccounts, store.activeDaysSince(firstCohort)),
            funnelWeeks(firstCohort, today, newAccounts, racesPredicted, inLeague),
            funnelSources(newAccounts.keySet(), store.sources(), racesPredicted, inLeague));
    }

    static List<UsageReport.FunnelWeek> funnelWeeks(LocalDate firstWeek, LocalDate today, Map<UUID, LocalDate> signUps,
                                                    Map<UUID, Integer> racesPredicted, Set<UUID> inLeague) {
        return firstWeek.datesUntil(today.plusDays(1), Period.ofWeeks(1))
            .map(week -> new UsageReport.FunnelWeek(week, funnel(
                signUps.keySet().stream().filter(id -> monday(signUps.get(id)).equals(week)).toList(),
                racesPredicted, inLeague)))
            .toList();
    }

    /** Only sources somebody came from, the largest first; unknown last. */
    static List<UsageReport.FunnelSource> funnelSources(Set<UUID> newAccounts, Map<UUID, SignUpSource> sources,
                                                        Map<UUID, Integer> racesPredicted, Set<UUID> inLeague) {
        Map<SignUpSource, List<UUID>> bySource = new HashMap<>(); // a null key is allowed here
        newAccounts.forEach(id -> bySource.computeIfAbsent(sources.get(id), s -> new ArrayList<>()).add(id));
        return bySource.entrySet().stream()
            .map(e -> new UsageReport.FunnelSource(e.getKey(), funnel(e.getValue(), racesPredicted, inLeague)))
            .sorted(Comparator.comparing((UsageReport.FunnelSource s) -> s.source() == null)
                .thenComparing(s -> -s.funnel().signUps())
                .thenComparing(s -> String.valueOf(s.source())))
            .toList();
    }

    private static UsageReport.Funnel funnel(Collection<UUID> people, Map<UUID, Integer> racesPredicted, Set<UUID> inLeague) {
        return new UsageReport.Funnel(people.size(),
            (int) people.stream().filter(id -> racesPredicted.getOrDefault(id, 0) >= 1).count(),
            (int) people.stream().filter(inLeague::contains).count(),
            (int) people.stream().filter(id -> racesPredicted.getOrDefault(id, 0) >= 2).count());
    }

    private static List<UsageReport.Day> days(LocalDate from, LocalDate today, List<UsageStore.DailyCount> counts,
                                              Map<UUID, LocalDate> signUps) {
        Map<LocalDate, Map<String, Integer>> active = new HashMap<>();
        for (var c : counts) {
            if (c.metric() == Metric.ACTIVE) {
                active.computeIfAbsent(c.day(), d -> new HashMap<>()).put(c.platform(), c.people());
            }
        }
        Map<LocalDate, Long> created = signUps.values().stream()
            .collect(Collectors.groupingBy(d -> d, Collectors.counting()));
        return from.datesUntil(today.plusDays(1))
            .map(d -> new UsageReport.Day(d, created.getOrDefault(d, 0L).intValue(), active.getOrDefault(d, Map.of())))
            .toList();
    }

    private static List<UsageReport.Feature> features(List<UsageStore.DailyCount> counts) {
        Map<Metric, Map<String, Integer>> uses = new EnumMap<>(Metric.class);
        for (var c : counts) {
            uses.computeIfAbsent(c.metric(), m -> new HashMap<>()).merge(c.platform(), c.people(), Integer::sum);
        }
        return Arrays.stream(Metric.values()).filter(m -> m != Metric.ACTIVE)
            .map(m -> new UsageReport.Feature(m, uses.getOrDefault(m, Map.of())))
            .toList();
    }

    static List<UsageReport.Cohort> cohorts(LocalDate firstWeek, LocalDate today, LocalDate trackedSince,
                                            Map<UUID, LocalDate> signUps, Map<UUID, Set<LocalDate>> activeDays) {
        List<UsageReport.Cohort> cohorts = new ArrayList<>();
        for (LocalDate week = firstWeek; !week.isAfter(today); week = week.plusWeeks(1)) {
            LocalDate monday = week;
            List<UUID> members = signUps.entrySet().stream()
                .filter(e -> monday(e.getValue()).equals(monday)).map(Map.Entry::getKey).toList();
            List<Integer> returned = new ArrayList<>();
            for (int n = 0; n < RETURN_WEEKS; n++) {
                int firstDay = 7 * n + 1;
                int lastDay = 7 * n + 7;
                // The first window opens for Monday's accounts, the last one closes for Sunday's.
                boolean known = trackedSince != null
                    && !monday.plusDays(firstDay).isBefore(trackedSince)
                    && monday.plusDays(6L + lastDay).isBefore(today);
                returned.add(!known ? null : (int) members.stream()
                    .filter(id -> activeDays.getOrDefault(id, Set.of()).stream().anyMatch(d ->
                        !d.isBefore(signUps.get(id).plusDays(firstDay)) && !d.isAfter(signUps.get(id).plusDays(lastDay))))
                    .count());
            }
            cohorts.add(new UsageReport.Cohort(monday, members.size(), returned));
        }
        return cohorts;
    }

    private static LocalDate monday(LocalDate day) {
        return day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }
}
