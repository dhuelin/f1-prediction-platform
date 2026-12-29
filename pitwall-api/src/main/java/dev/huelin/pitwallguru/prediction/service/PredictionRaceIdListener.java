package dev.huelin.pitwallguru.prediction.service;

import dev.huelin.pitwallguru.f1data.api.RaceIdsChangedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Keeps predictions with their race when rounds are renumbered (#374). */
@Component
public class PredictionRaceIdListener {

    private final JdbcTemplate jdbc;

    public PredictionRaceIdListener(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @EventListener
    public void onRaceIdsChanged(RaceIdsChangedEvent event) {
        event.applyTo(jdbc, "predictions", "race_id");
    }
}
