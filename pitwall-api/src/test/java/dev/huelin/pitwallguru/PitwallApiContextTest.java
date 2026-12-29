package dev.huelin.pitwallguru;

import dev.huelin.pitwallguru.league.api.LeagueDirectory;
import dev.huelin.pitwallguru.prediction.api.PredictionDirectory;
import dev.huelin.pitwallguru.scoring.api.ScoringDirectory;
import dev.huelin.pitwallguru.scoring.internal.LeagueLookup;
import dev.huelin.pitwallguru.scoring.internal.PredictionLookup;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Guards the consolidation of six services into one application.
 *
 * Merging six Spring Boot apps means six component scans, six sets of
 * @Configuration classes and six Flyway histories share one context. Two
 * startup-fatal collisions showed up that way and neither was visible to any
 * unit test: three classes named GlobalExceptionHandler, and two named
 * F1DataClient — component scanning derives bean names from simple class names,
 * so each pair aborted startup with ConflictingBeanDefinitionException.
 *
 * This test fails loudly on the next such collision instead of leaving it to be
 * discovered by a deploy.
 */
@SpringBootTest
@Testcontainers
class PitwallApiContextTest {

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired PredictionDirectory predictionDirectory;
    @Autowired LeagueDirectory leagueDirectory;
    @Autowired ScoringDirectory scoringDirectory;
    @Autowired PredictionLookup predictionLookup;
    @Autowired LeagueLookup leagueLookup;
    @Autowired JdbcTemplate jdbc;

    @Test
    void allSixDomainsShareOneContext() {
        // The in-process contracts that replaced the HTTP hops between services
        assertThat(predictionDirectory).isNotNull();
        assertThat(leagueDirectory).isNotNull();
        assertThat(scoringDirectory).isNotNull();
        assertThat(predictionLookup).isNotNull();
        assertThat(leagueLookup).isNotNull();
    }

    @Test
    void allMigrationsApplyToTheSingleDatabase() throws java.io.IOException {
        Integer applied = jdbc.queryForObject(
            "select count(*) from flyway_schema_history where success", Integer.class);
        // One per file in db/migration (counted, so parallel branches adding
        // migrations do not fight over a number here).
        int files = new org.springframework.core.io.support.PathMatchingResourcePatternResolver()
            .getResources("classpath:db/migration/V*.sql").length;
        assertThat(files).isGreaterThanOrEqualTo(20);
        assertThat(applied).isEqualTo(files);

        // Every domain's tables now live in one schema; JPA runs with
        // ddl-auto=validate, so booting at all proves the entities still match.
        List<String> tables = jdbc.queryForList(
            "select table_name from information_schema.tables where table_schema = 'public'",
            String.class);
        assertThat(tables).contains(
            "users", "refresh_tokens", "oauth_accounts",
            "leagues", "league_members", "scoring_configs",
            "predictions", "prediction_entries", "bonus_bets",
            "race_scores", "league_standings",
            "device_tokens", "notification_preferences",
            "race_analytics_events", "prediction_participation_stats",
            "usage_active_users", "usage_daily",
            "races", "sessions", "drivers", "race_results");
    }
}
