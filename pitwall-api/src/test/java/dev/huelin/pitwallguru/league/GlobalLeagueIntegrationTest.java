package dev.huelin.pitwallguru.league;

import dev.huelin.pitwallguru.league.model.League;
import dev.huelin.pitwallguru.league.repository.LeagueMemberRepository;
import dev.huelin.pitwallguru.league.repository.LeagueRepository;
import dev.huelin.pitwallguru.league.service.GlobalLeague;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** #316 against Postgres: V26, sign-up joins after commit, restarts stay idempotent, no leaving. */
@SpringBootTest(properties = "pitwall.global-league.enabled=true")
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers
class GlobalLeagueIntegrationTest {

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired MockMvc mockMvc;
    @Autowired LeagueRepository leagues;
    @Autowired LeagueMemberRepository members;
    @Autowired GlobalLeague globalLeague;
    @Autowired ObjectMapper json;

    @Test
    void signUpJoinsTheGlobalLeagueWhichCantBeLeft() throws Exception {
        League global = leagues.findFirstByGlobalTrue().orElseThrow();
        assertThat(global.getAdminUserId()).isEqualTo(GlobalLeague.NO_ADMIN);

        String body = mockMvc.perform(post("/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"solo@example.invalid","username":"solo316","password":"Passw0rd!long"}
                    """))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        JsonNode token = json.readTree(body);
        assertThat(token.has("accessToken")).isTrue();

        UUID userId = members.findByLeagueId(global.getId()).stream()
            .map(m -> m.getUserId()).findFirst().orElseThrow();

        // A restart neither makes a second league nor a second membership.
        globalLeague.onStartup();
        globalLeague.onStartup();
        assertThat(leagues.findAll().stream().filter(League::isGlobal)).hasSize(1);
        assertThat(members.findByLeagueId(global.getId())).hasSize(1);

        mockMvc.perform(post("/leagues/" + global.getId() + "/leave").header("X-User-Id", userId))
            .andExpect(status().isConflict());
        assertThat(members.findByLeagueIdAndUserId(global.getId(), userId)).isPresent();
    }
}
