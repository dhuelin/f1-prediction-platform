package dev.huelin.pitwallguru.sim;

import dev.huelin.pitwallguru.f1data.client.F1Feed;
import tools.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.DependsOn;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Clock;
import java.time.Instant;
import java.util.List;

/**
 * Season simulation for the test environment: a movable clock and a replayed
 * season instead of the live F1 feeds. Only with the "sim" Spring profile
 * (SPRING_PROFILES_ACTIVE=sim, see application-sim.yml). The live Jolpica
 * client and the system clock do not exist in that profile, and it refuses to
 * start with production push notifications on.
 */
@Configuration
@Profile("sim")
public class SimulationConfig {

    private static final Logger log = LoggerFactory.getLogger(SimulationConfig.class);

    @Bean
    @DependsOn("flywayInitializer")
    public SimulationClock simulationClock(@Value("${pitwall.sim.season:2026}") int season,
                                 @Value("${pitwall.sim.start:}") String start,
                                 @Value("${apns.production:false}") boolean productionPush,
                                 ReplaySeason replaySeason,
                                 JdbcTemplate jdbc) {
        if (productionPush) {
            throw new IllegalStateException("Season simulation refused: APNS_PRODUCTION is on, "
                + "which only production sets. Never run the sim profile in production.");
        }
        Instant startAt = start.isBlank() ? replaySeason.defaultStart() : Instant.parse(start);
        // A restart resumes the replay where it was (sim_state, saved by SimulationService),
        // before any poller reads the clock.
        List<Instant> saved = jdbc.query("select simulated_now from sim_state where id = 1",
            (rs, i) -> rs.getTimestamp(1).toInstant());
        if (!saved.isEmpty()) startAt = saved.get(0);
        log.warn("SEASON SIMULATION ON: replaying {} with the clock at {}. Never enable this in production.",
            season, startAt);
        return new SimulationClock(Clock.systemUTC(), startAt);
    }

    @Bean
    public ReplaySeason replaySeason(@Value("${pitwall.sim.season:2026}") int season, ObjectMapper mapper) {
        return ReplaySeason.load(season, mapper);
    }

    /**
     * The recorded seasons carry no safety-car data, and a replay must not reach
     * live OpenF1: every replayed session had none, as before #250.
     */
    @Bean
    public dev.huelin.pitwallguru.f1data.client.SafetyCarSource replaySafetyCars() {
        return (season, type, scheduledAt) -> java.util.OptionalInt.of(0);
    }

    @Bean
    public F1Feed replayF1Feed(ReplaySeason replaySeason, Clock clock) {
        return new ReplayF1Feed(replaySeason, clock);
    }
}
