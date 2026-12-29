package dev.huelin.pitwallguru.config;

import org.springframework.context.annotation.Profile;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;

/**
 * The one source of "now" for deadlines, race-weekend detection, result polling
 * and race status. Real UTC time, unless the season simulation provides its own
 * clock (dev.huelin.pitwallguru.sim.SimulationConfig, profile "sim").
 */
@Configuration
public class ClockConfig {

    @Bean
    @Profile("!sim")
    public Clock clock() {
        return Clock.systemUTC();
    }
}
