package dev.huelin.pitwallguru.analytics.usage;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * GET /analytics/usage. Platform keys are WEB, IOS, ANDROID and ALL (a person
 * once, whatever they used); a platform nobody used is missing, not 0.
 *
 * @param trackedSince first day anything was counted, null before the first
 */
public record UsageReport(
    long accounts,
    LocalDate trackedSince,
    Map<String, Integer> activeLast7Days,
    Map<String, Integer> activeLast28Days,
    List<Day> days,
    List<Feature> features,
    List<Cohort> cohorts,
    List<FunnelWeek> funnel,
    List<FunnelSource> sources) {

    /** One UTC day; every day of the period is present, quiet ones too. */
    public record Day(LocalDate day, int signUps, Map<String, Integer> active) {}

    /** Uses over the period, counting each person once per day. */
    public record Feature(Metric metric, Map<String, Integer> uses) {}

    /**
     * Accounts created in the week starting on this Monday, and how many of them
     * were active 1 to 7, 8 to 14, 15 to 21 and 22 to 28 days after signing up.
     * Null where that is not known: not over yet for all of them, or before
     * counting began.
     */
    public record Cohort(LocalDate week, int signUps, List<Integer> returned) {}

    /**
     * How far new accounts got (#393). Each number counts on its own: someone in a
     * league without a prediction counts in inLeague only.
     *
     * @param predicted     saved a prediction for at least one race
     * @param inLeague      in a league besides the global one, which everyone joins
     * @param predictedMore saved predictions for two or more races
     */
    public record Funnel(int signUps, int predicted, int inLeague, int predictedMore) {}

    /** Accounts created in the week starting on this Monday. */
    public record FunnelWeek(LocalDate week, Funnel funnel) {}

    /** The same accounts by where they came from; null for those that came without a known source. */
    public record FunnelSource(SignUpSource source, Funnel funnel) {}
}
