package com.f1predict.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;

/**
 * The one source of "now" for deadlines, race-weekend detection, result polling
 * and race status. Real UTC time, unless the season simulation provides its own
 * clock (com.f1predict.sim.SimulationConfig).
 */
@Configuration
public class ClockConfig {

    @Bean
    @ConditionalOnProperty(name = "pitwall.sim.enabled", havingValue = "false", matchIfMissing = true)
    public Clock clock() {
        return Clock.systemUTC();
    }
}
