package dev.huelin.pitwallguru.edge;

import dev.huelin.pitwallguru.auth.api.AuthDirectory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.CorsFilter;

import java.time.Clock;
import java.util.List;

/**
 * Registers the CORS filter and {@link EdgeFilter} ahead of everything else,
 * CORS first, so that even a 401 carries the CORS headers the browser needs to
 * show it to the web app.
 *
 * The bean names end in "Registration" on purpose: Spring Security looks up a
 * bean named "corsFilter" and expects a CorsFilter, so a registration bean of
 * that name fails the security filter chain at startup.
 */
@Configuration
public class EdgeConfig {

    // 1 token/s, 60-token bucket, 10 tokens per join: 6 attempts back-to-back,
    // then one every 10 s. A human retyping a code never notices; an account is
    // capped near 8,600 tries a day against a 50-bit code space.
    private final TokenBucketLimiter joinLimiter = new TokenBucketLimiter(1, 60, 10, Clock.systemUTC());

    @Bean
    public FilterRegistrationBean<CorsFilter> corsFilterRegistration(
            @Value("${cors.allowed-origins}") List<String> allowedOrigins) {
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOrigins(allowedOrigins);
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("*"));
        config.setAllowCredentials(true);
        config.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        FilterRegistrationBean<CorsFilter> bean = new FilterRegistrationBean<>(new CorsFilter(source));
        bean.setOrder(Ordered.HIGHEST_PRECEDENCE);
        return bean;
    }

    @Bean
    public FilterRegistrationBean<EdgeFilter> edgeFilterRegistration(@Value("${jwt.secret}") String jwtSecret,
                                                                   AuthDirectory authDirectory) {
        FilterRegistrationBean<EdgeFilter> bean = new FilterRegistrationBean<>(
            new EdgeFilter(jwtSecret, joinLimiter, authDirectory::exists));
        bean.setOrder(Ordered.HIGHEST_PRECEDENCE + 10);
        return bean;
    }

    @Scheduled(fixedDelay = 600_000)
    void evictIdleBuckets() {
        joinLimiter.evictFull();
    }
}
