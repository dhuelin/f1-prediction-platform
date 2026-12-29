package dev.huelin.pitwallguru.scoring.service;

import dev.huelin.pitwallguru.f1data.api.RaceIdsChangedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Keeps race_scores with their race when rounds are renumbered (#374). */
@Component
public class ScoreRaceIdListener {

    private final JdbcTemplate jdbc;

    public ScoreRaceIdListener(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @EventListener
    public void onRaceIdsChanged(RaceIdsChangedEvent event) {
        event.applyTo(jdbc, "race_scores", "race_id");
    }
}
