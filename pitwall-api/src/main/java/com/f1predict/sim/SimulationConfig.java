package com.f1predict.sim;

import com.f1predict.f1data.client.F1Feed;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;

import java.time.Clock;
import java.time.Instant;

/**
 * Season simulation for the test environment: a movable clock and a replayed
 * season instead of the live F1 feeds. Off unless pitwall.sim.enabled=true;
 * production never sets it.
 */
@Configuration
@ConditionalOnProperty(name = "pitwall.sim.enabled", havingValue = "true")
public class SimulationConfig {

    private static final Logger log = LoggerFactory.getLogger(SimulationConfig.class);

    @Bean
    public SimulationClock simulationClock(@Value("${pitwall.sim.season:2026}") int season,
                                 @Value("${pitwall.sim.start:}") String start,
                                 ReplaySeason replaySeason) {
        Instant startAt = start.isBlank() ? replaySeason.defaultStart() : Instant.parse(start);
        log.warn("SEASON SIMULATION ON: replaying {} with the clock at {}. Never enable this in production.",
            season, startAt);
        return new SimulationClock(Clock.systemUTC(), startAt);
    }

    @Bean
    public ReplaySeason replaySeason(@Value("${pitwall.sim.season:2026}") int season, ObjectMapper mapper) {
        return ReplaySeason.load(season, mapper);
    }

    @Bean
    @Primary
    public F1Feed replayF1Feed(ReplaySeason replaySeason, Clock clock) {
        return new ReplayF1Feed(replaySeason, clock);
    }
}
