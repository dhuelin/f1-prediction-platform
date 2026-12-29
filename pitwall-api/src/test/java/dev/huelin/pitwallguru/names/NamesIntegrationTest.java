package dev.huelin.pitwallguru.names;

import dev.huelin.pitwallguru.auth.model.OAuthAccount;
import dev.huelin.pitwallguru.auth.repository.UserRepository;
import dev.huelin.pitwallguru.auth.service.AuthMailer;
import dev.huelin.pitwallguru.auth.service.AuthService;
import dev.huelin.pitwallguru.auth.service.OAuth2Service;
import dev.huelin.pitwallguru.auth.model.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Made-up names and asking for a real one (#380); refused and reported names (#387). */
@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers
class NamesIntegrationTest {

    private static final UUID OWNER = UUID.randomUUID();

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("pitwall.admins", OWNER::toString);
    }

    @Autowired MockMvc mvc;
    @Autowired OAuth2Service oauth;
    @Autowired AuthService auth;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired NameReportService reports;
    @MockitoBean AuthMailer mailer;

    @BeforeEach
    void clean() {
        jdbc.update("DELETE FROM leagues");
        jdbc.update("DELETE FROM users");
    }

    private User player(String name) {
        User u = new User();
        u.setEmail(name.toLowerCase().replace(" ", "") + "@example.com");
        u.setUsername(name);
        return users.save(u);
    }

    private String target(String kind, UUID id) {
        return "{\"kind\":\"%s\",\"id\":\"%s\"}".formatted(kind, id);
    }

    private org.springframework.test.web.servlet.ResultActions send(String path, UUID as, String body) throws Exception {
        return mvc.perform(post(path).header("X-User-Id", as).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    @Test
    void aHundredAppleSignUpsAllGetTheirOwnNeutralName() {
        for (int i = 0; i < 100; i++) {
            oauth.handleOAuth("apple" + i + "@example.com", true, "sub-" + i, OAuthAccount.OAuthProvider.APPLE);
        }
        assertThat(users.findAll()).hasSize(100)
            .allSatisfy(u -> {
                assertThat(u.getUsername()).matches("Player \\d{6,}");
                assertThat(u.isUsernameChosen()).isFalse();
            });
    }

    @Test
    void aNewGooglePlayerIsAskedUntilTheyChooseAName() throws Exception {
        oauth.handleOAuth("g@example.com", true, "g-1", OAuthAccount.OAuthProvider.GOOGLE);
        UUID id = users.findByEmail("g@example.com").orElseThrow().getId();
        mvc.perform(get("/auth/me").header("X-User-Id", id)).andExpect(jsonPath("$.usernameChosen").value(false));

        mvc.perform(patch("/auth/profile").header("X-User-Id", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"nazi\"}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(NameFilter.REFUSED));
        mvc.perform(patch("/auth/profile").header("X-User-Id", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"Lena\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.usernameChosen").value(true));
        // Signing in again doesn't ask again.
        oauth.handleOAuth(null, true, "g-1", OAuthAccount.OAuthProvider.GOOGLE);
        assertThat(auth.getProfile(id).orElseThrow().usernameChosen()).isTrue();
    }

    @Test
    void registrationAndLeaguesRefuseOffensiveNames() throws Exception {
        mvc.perform(post("/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"x@example.com\",\"username\":\"H1tler\",\"password\":\"securepass123\"}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(NameFilter.REFUSED));
        send("/leagues", player("Marco").getId(), "{\"name\":\"fuck you all\"}")
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(NameFilter.REFUSED));
        send("/leagues", player("Nico").getId(), "{\"name\":\"two\\nlines\"}").andExpect(status().isBadRequest());
        assertThat(users.findByEmail("x@example.com")).isEmpty();
    }

    @Test
    void reportedPlayerNameReachesSupportAndTheOwnerResetsIt() throws Exception {
        UUID rude = player("Rude name").getId(), a = player("Anna").getId(), b = player("Bert").getId();
        send("/leagues/names/reports", a, target("PLAYER", rude)).andExpect(status().isNoContent());
        send("/leagues/names/reports", a, target("PLAYER", rude)).andExpect(status().isNoContent());
        send("/leagues/names/reports", b, target("PLAYER", rude)).andExpect(status().isNoContent());

        // Without a mail server the reports wait; then one mail tells about all new ones, once.
        reports.mailNewReports();
        verify(mailer, never()).sendNameReports(anyInt());
        when(mailer.isConfigured()).thenReturn(true);
        when(mailer.sendNameReports(anyInt())).thenReturn(true);
        reports.mailNewReports();
        reports.mailNewReports();
        verify(mailer, times(1)).sendNameReports(2);

        mvc.perform(get("/leagues/names/reports").header("X-User-Id", a)).andExpect(status().isForbidden());
        mvc.perform(get("/leagues/names/reports").header("X-User-Id", OWNER)).andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(1)))
            .andExpect(jsonPath("$[0].name").value("Rude name"))
            .andExpect(jsonPath("$[0].reports").value(2));

        send("/leagues/names/reports/reset", a, target("PLAYER", rude)).andExpect(status().isForbidden());
        send("/leagues/names/reports/reset", OWNER, target("PLAYER", rude)).andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value(org.hamcrest.Matchers.startsWith("Player ")));
        assertThat(users.findById(rude).orElseThrow().isUsernameChosen()).isFalse();
        mvc.perform(get("/leagues/names/reports").header("X-User-Id", OWNER)).andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void leagueNamesCanBeResetOrKept() throws Exception {
        UUID admin = player("Admin").getId(), other = player("Other").getId();
        send("/leagues", admin, "{\"name\":\"Odd league\"}").andExpect(status().isCreated());
        send("/leagues", admin, "{\"name\":\"Secret league\",\"visibility\":\"PRIVATE\"}").andExpect(status().isCreated());
        UUID open = jdbc.queryForObject("SELECT id FROM leagues WHERE name = 'Odd league'", UUID.class);
        UUID secret = jdbc.queryForObject("SELECT id FROM leagues WHERE name = 'Secret league'", UUID.class);

        send("/leagues/names/reports", other, target("LEAGUE", secret)).andExpect(status().isNotFound());
        send("/leagues/names/reports", other, target("LEAGUE", UUID.randomUUID())).andExpect(status().isNotFound());
        send("/leagues/names/reports", other, target("LEAGUE", open)).andExpect(status().isNoContent());
        send("/leagues/names/reports/keep", OWNER, target("LEAGUE", open)).andExpect(status().isNoContent());
        mvc.perform(get("/leagues/names/reports").header("X-User-Id", OWNER)).andExpect(jsonPath("$", hasSize(0)));
        send("/leagues/names/reports/reset", OWNER, target("LEAGUE", open)).andExpect(jsonPath("$.name").value(org.hamcrest.Matchers.startsWith("League ")));
    }

    @Test
    void reportsGoWithTheAccounts() throws Exception {
        UUID a = player("Anna").getId(), b = player("Bert").getId(), c = player("Carl").getId();
        send("/leagues/names/reports", a, target("PLAYER", b));
        send("/leagues/names/reports", b, target("PLAYER", c));
        auth.deleteAccount(b);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM name_reports", Integer.class)).isZero();
    }

    @Test
    void onePlayerCannotFloodTheList() throws Exception {
        UUID a = player("Anna").getId();
        for (int i = 0; i < NameReportService.MAX_OPEN_PER_PLAYER; i++) {
            send("/leagues/names/reports", a, target("PLAYER", player("Other " + i).getId())).andExpect(status().isNoContent());
        }
        send("/leagues/names/reports", a, target("PLAYER", player("One more").getId())).andExpect(status().isTooManyRequests());
    }
}
