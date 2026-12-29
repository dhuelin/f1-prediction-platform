package dev.huelin.pitwallguru.analytics.usage;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Tables usage_active_users, usage_opt_outs and usage_daily (V27), and
 * usage_sign_up_sources (V33). All but usage_daily reference users, so deleting an account erases its rows.
 */
@Repository
public class UsageStore {

    /** Rows of usage_daily that count a person once across platforms. */
    static final String ALL = "ALL";

    /** How many days, today included, active days and sign-up sources are kept. Stated in the privacy policy. */
    static final int KEEP_DAYS = 90;

    public record DailyCount(LocalDate day, String platform, Metric metric, int people) {}

    private final JdbcTemplate jdbc;

    public UsageStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Marks the account active; the totals only move the first time that day.
     * False if the account is not to be counted: deleted, or opted out.
     */
    @Transactional
    public boolean recordActive(LocalDate day, UUID userId, Platform platform) {
        // One request at a time per account, so that a first visit on two
        // platforms at once still counts as one person in ALL.
        jdbc.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", rs -> {}, "usage:" + userId);
        boolean counted = Boolean.TRUE.equals(jdbc.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM users WHERE id = ?) "
                + "AND NOT EXISTS (SELECT 1 FROM usage_opt_outs WHERE user_id = ?)", Boolean.class, userId, userId));
        if (!counted) return false;
        boolean firstToday = jdbc.queryForObject(
            "SELECT count(*) FROM usage_active_users WHERE day = ? AND user_id = ?", Integer.class, day, userId) == 0;
        int added = jdbc.update(
            "INSERT INTO usage_active_users (day, user_id, platform) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
            day, userId, platform.name());
        if (added == 1) {
            increment(day, platform.name(), Metric.ACTIVE);
            if (firstToday) increment(day, ALL, Metric.ACTIVE);
        }
        return true;
    }

    public void increment(LocalDate day, String platform, Metric metric) {
        jdbc.update(
            "INSERT INTO usage_daily (day, platform, metric, people) VALUES (?, ?, ?, 1) "
                + "ON CONFLICT (day, platform, metric) DO UPDATE SET people = usage_daily.people + 1",
            day, platform, metric.name());
    }

    public List<DailyCount> dailySince(LocalDate from) {
        return jdbc.query("SELECT day, platform, metric, people FROM usage_daily WHERE day >= ? ORDER BY day",
            (rs, i) -> new DailyCount(rs.getObject("day", LocalDate.class), rs.getString("platform"),
                Metric.valueOf(rs.getString("metric")), rs.getInt("people")),
            from);
    }

    /** Different people active since the given day, per platform and in ALL. */
    public Map<String, Integer> peopleSince(LocalDate from) {
        Map<String, Integer> people = new HashMap<>();
        jdbc.query("SELECT platform, count(DISTINCT user_id) AS people FROM usage_active_users "
                + "WHERE day >= ? GROUP BY platform",
            rs -> { people.put(rs.getString("platform"), rs.getInt("people")); }, from);
        people.put(ALL, jdbc.queryForObject(
            "SELECT count(DISTINCT user_id) FROM usage_active_users WHERE day >= ?", Integer.class, from));
        return people;
    }

    public Map<UUID, Set<LocalDate>> activeDaysSince(LocalDate from) {
        Map<UUID, Set<LocalDate>> days = new HashMap<>();
        jdbc.query("SELECT DISTINCT user_id, day FROM usage_active_users WHERE day >= ?",
            rs -> {
                days.computeIfAbsent(rs.getObject("user_id", UUID.class), id -> new HashSet<>())
                    .add(rs.getObject("day", LocalDate.class));
            }, from);
        return days;
    }

    /** Notes where an account came from, once, within an hour of its sign-up and unless its owner objected. */
    public void recordSource(UUID userId, String ref) {
        jdbc.update(
            "INSERT INTO usage_sign_up_sources (user_id, day, source) "
                + "SELECT id, ?, ? FROM users WHERE id = ? AND created_at > now() - INTERVAL '1 hour' "
                + "AND NOT EXISTS (SELECT 1 FROM usage_opt_outs WHERE user_id = users.id) ON CONFLICT DO NOTHING",
            LocalDate.now(ZoneOffset.UTC), SignUpSource.of(ref).name(), userId);
    }

    /** Accounts whose source is known. */
    public Map<UUID, SignUpSource> sources() {
        Map<UUID, SignUpSource> sources = new HashMap<>();
        jdbc.query("SELECT user_id, source FROM usage_sign_up_sources",
            rs -> { sources.put(rs.getObject("user_id", UUID.class), SignUpSource.valueOf(rs.getString("source"))); });
        return sources;
    }

    public Set<UUID> optedOut() {
        return new HashSet<>(jdbc.queryForList("SELECT user_id FROM usage_opt_outs", UUID.class));
    }

    /** The first day anything was counted, or null. */
    public LocalDate firstDay() {
        return jdbc.queryForObject("SELECT min(day) FROM usage_daily", LocalDate.class);
    }

    @Scheduled(cron = "0 15 3 * * *")
    public void purgeOld() {
        purgeBefore(LocalDate.now(ZoneOffset.UTC).minusDays(KEEP_DAYS - 1L));
    }

    void purgeBefore(LocalDate day) {
        jdbc.update("DELETE FROM usage_active_users WHERE day < ?", day);
        jdbc.update("DELETE FROM usage_sign_up_sources WHERE day < ?", day);
    }
}
