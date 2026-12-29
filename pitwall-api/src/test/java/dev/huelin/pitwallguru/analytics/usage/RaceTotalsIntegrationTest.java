package dev.huelin.pitwallguru.analytics.usage;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** The dashboard's numbers through the whole app, edge filter included. */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class RaceTotalsIntegrationTest {

    private static final String KEY = "0123456789abcdef0123456789abcdef";

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("pitwall.stats-key", () -> KEY);
    }

    @Autowired MockMvc mockMvc;
    @Autowired JdbcTemplate jdbc;

    @Test
    void withoutTheKeyThereIsNothingThere() throws Exception {
        mockMvc.perform(get("/analytics/race-totals")).andExpect(status().isNotFound());
        mockMvc.perform(get("/analytics/race-totals").header("X-Pitwall-Stats-Key", KEY + "x"))
            .andExpect(status().isNotFound());
        // The rest of /analytics still needs an account.
        mockMvc.perform(get("/analytics/usage").header("X-Pitwall-Stats-Key", KEY))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void countsPeopleRaceByRace() throws Exception {
        race("2030-01", -21, "NORMAL");
        race("2030-02", -14, "NORMAL");
        race("2030-03", -7, "CANCELLED");
        race("2030-04", -1, "NORMAL");
        race("2030-06", 14, "NORMAL");
        race("2030-05", 7, "NORMAL");
        UUID ann = user("ann", 1);
        UUID ben = user("ben", 30);
        UUID cleo = user("cleo", 30);
        UUID dan = user("dan", 30);
        picks(dan, "2030-01", "RACE");
        picks(ann, "2030-02", "RACE");
        picks(ben, "2030-02", "SPRINT");
        picks(cleo, "2030-02", "RACE");
        picks(ben, "2030-03", "RACE");
        picks(ann, "2030-04", "RACE");
        picks(ann, "2030-04", "SPRINT");
        picks(cleo, "2030-04", "RACE");
        picks(ben, "2030-05", "RACE");
        jdbc.update("INSERT INTO usage_opt_outs (user_id) VALUES (?)", cleo);

        mockMvc.perform(get("/analytics/race-totals").header("X-Pitwall-Stats-Key", KEY))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(jsonPath("$.latest.raceId").value("2030-04"))
            .andExpect(jsonPath("$.latest.name").value("Grand Prix 2030-04"))
            .andExpect(jsonPath("$.latest.startsAt").isString())
            .andExpect(jsonPath("$.latest.people").value(2))
            .andExpect(jsonPath("$.previous.raceId").value("2030-02"))
            .andExpect(jsonPath("$.previous.people").value(3))
            .andExpect(jsonPath("$.returned").value(1))
            .andExpect(jsonPath("$.returnedOf").value(2))
            .andExpect(jsonPath("$.next.raceId").value("2030-05"))
            .andExpect(jsonPath("$.next.people").value(1))
            .andExpect(jsonPath("$.newPlayers").value(1));
    }

    private void race(String id, int inDays, String ruling) {
        Timestamp at = Timestamp.from(Instant.now().plus(Duration.ofDays(inDays)));
        jdbc.update("INSERT INTO races (id, season, round, race_name, circuit_name, country, race_date) "
            + "VALUES (?, 2030, ?, ?, 'Circuit', 'Country', ?)", id, Integer.parseInt(id.substring(5)), "Grand Prix " + id, at);
        jdbc.update("INSERT INTO sessions (race_id, session_type, scheduled_at, ruling) VALUES (?, 'RACE', ?, ?)", id, at, ruling);
    }

    private UUID user(String name, int daysOld) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO users (id, email, username, created_at) VALUES (?, ?, ?, ?)", id, name + "@example.com",
            name, Timestamp.from(Instant.now().minus(Duration.ofDays(daysOld))));
        return id;
    }

    private void picks(UUID user, String race, String session) {
        jdbc.update("INSERT INTO predictions (user_id, race_id, session_type) VALUES (?, ?, ?)", user, race, session);
    }
}
