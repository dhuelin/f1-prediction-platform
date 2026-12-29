package dev.huelin.pitwallguru.analytics.service;

import dev.huelin.pitwallguru.f1data.api.RaceIdsChangedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Keeps the race statistics with their race when rounds are renumbered (#374). */
@Component
public class AnalyticsRaceIdListener {

    private final JdbcTemplate jdbc;

    public AnalyticsRaceIdListener(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @EventListener
    public void onRaceIdsChanged(RaceIdsChangedEvent event) {
        event.applyTo(jdbc, "race_analytics_events", "race_id");
        event.applyTo(jdbc, "prediction_participation_stats", "race_id");
    }
}
