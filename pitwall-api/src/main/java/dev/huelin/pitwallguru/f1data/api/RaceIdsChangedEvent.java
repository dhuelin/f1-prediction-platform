package dev.huelin.pitwallguru.f1data.api;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Map;

/**
 * Published (synchronously, inside the calendar sync's transaction) when a season's
 * rounds were renumbered, because a race was cancelled or added (#374). Race ids are
 * "season-round", so every domain that stores one listens and moves its rows along.
 *
 * @param ids    old race id to new one. A race that left the calendar moves to a
 *               parking id no other race can take, and back from it if it returns.
 * @param rounds old round to new one, for the races still on the calendar
 */
public record RaceIdsChangedEvent(int season, Map<String, String> ids, Map<Integer, Integer> rounds) {

    /** Moves the ids in one column. Two steps, as an id can be the old one of a race and the new one of another. */
    public void applyTo(JdbcTemplate jdbc, String table, String column) {
        String sql = "UPDATE " + table + " SET " + column + " = ? WHERE " + column + " = ?";
        ids.forEach((from, to) -> jdbc.update(sql, "tmp:" + to, from));
        ids.values().forEach(to -> jdbc.update(sql, to, "tmp:" + to));
    }
}
