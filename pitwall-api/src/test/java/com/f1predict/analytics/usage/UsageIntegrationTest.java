package com.f1predict.analytics.usage;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Usage counting through the whole app, edge filter included. */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class UsageIntegrationTest {

    private static final UUID OWNER = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final String WEB = "Mozilla/5.0 (Macintosh)";
    private static final String IOS = "PitwallGuru/108 CFNetwork/3826 Darwin/25.0.0";

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("pitwall.admins", OWNER::toString);
    }

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired UsageStore store;
    @Autowired UsageReportService reports;
    @Autowired @Qualifier("requestMappingHandlerMapping") RequestMappingHandlerMapping mappings;

    private final LocalDate today = LocalDate.now(ZoneOffset.UTC);

    @Test
    void countsPeopleOncePerDayAndErasesThemWithTheAccount() throws Exception {
        String ann = register("ann");
        call(get("/auth/me"), ann, WEB).andExpect(status().isOk());
        call(get("/auth/me"), ann, WEB).andExpect(status().isOk());
        call(get("/auth/me"), ann, IOS).andExpect(status().isOk());
        String league = "{\"name\":\"Usage league\",\"visibility\":\"PRIVATE\"}";
        call(post("/leagues").contentType(MediaType.APPLICATION_JSON).content(league), ann, IOS)
            .andExpect(status().is2xxSuccessful());
        // Neither the deploy smoke test nor a refused request is usage.
        String smoke = register("smoke");
        call(get("/auth/me"), smoke, "curl/8.5.0").andExpect(status().isOk());
        call(get("/analytics/usage"), smoke, WEB).andExpect(status().isForbidden());

        UsageReport report = reports.report(today, 7);
        assertThat(report.days()).hasSize(7);
        UsageReport.Day last = report.days().get(6);
        assertThat(last.day()).isEqualTo(today);
        assertThat(last.signUps()).isEqualTo(2);
        assertThat(last.active()).containsOnly(
            org.assertj.core.api.Assertions.entry("WEB", 1),
            org.assertj.core.api.Assertions.entry("IOS", 1),
            org.assertj.core.api.Assertions.entry("ALL", 1));
        assertThat(report.activeLast28Days()).containsEntry("ALL", 1);
        assertThat(report.features()).filteredOn(f -> f.metric() == Metric.LEAGUE_CREATED)
            .singleElement().satisfies(f -> assertThat(f.uses()).containsEntry("ALL", 1).containsEntry("IOS", 1));

        call(delete("/auth/me"), ann, WEB).andExpect(status().isNoContent());
        call(delete("/auth/me"), smoke, WEB).andExpect(status().isNoContent());

        assertThat(jdbc.queryForObject("SELECT count(*) FROM usage_active_users", Integer.class)).isZero();
        assertThat(reports.report(today, 7).days().get(6).active()).containsEntry("ALL", 1);
    }

    @Test
    void oldActivityIsPurged() throws Exception {
        register("old");
        UUID someone = jdbc.queryForObject("SELECT id FROM users WHERE username = 'old'", UUID.class);
        LocalDate old = LocalDate.of(2020, 1, 1);
        store.recordActive(old, someone, Platform.WEB);
        store.recordActive(old.plusDays(1), someone, Platform.WEB);

        store.purgeBefore(old.plusDays(1));

        assertThat(jdbc.queryForList("SELECT day FROM usage_active_users WHERE user_id = ?", LocalDate.class, someone))
            .containsExactly(old.plusDays(1));
        jdbc.update("DELETE FROM users WHERE id = ?", someone);
        jdbc.update("DELETE FROM usage_daily WHERE day < '2021-01-01'");
    }

    @Test
    void someoneWhoObjectedIsNotCounted() throws Exception {
        register("objector");
        UUID id = jdbc.queryForObject("SELECT id FROM users WHERE username = 'objector'", UUID.class);
        jdbc.update("INSERT INTO usage_opt_outs (user_id) VALUES (?)", id);

        assertThat(store.recordActive(LocalDate.of(2020, 1, 1), id, Platform.WEB)).isFalse();

        assertThat(jdbc.queryForObject("SELECT count(*) FROM usage_active_users WHERE user_id = ?", Integer.class, id))
            .isZero();
        jdbc.update("DELETE FROM users WHERE id = ?", id);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM usage_opt_outs", Integer.class)).isZero();
    }

    @Test
    void theFunnelFollowsNewAccountsFromTheirSource() throws Exception {
        String dora = register("dora");
        UUID id = jdbc.queryForObject("SELECT id FROM users WHERE username = 'dora'", UUID.class);
        source(dora, "reddit");
        source(dora, "discord"); // the first one stays
        call(post("/leagues").contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":\"Funnel league\",\"visibility\":\"PRIVATE\"}"), dora, WEB)
            .andExpect(status().is2xxSuccessful());
        for (String[] p : new String[][] {{"2027-01", "SPRINT"}, {"2027-01", "RACE"}, {"2027-02", "RACE"}}) {
            jdbc.update("INSERT INTO predictions (user_id, race_id, session_type) VALUES (?, ?, ?)", id, p[0], p[1]);
        }
        // An account that isn't new has no sign-up to explain; one whose owner objected isn't followed.
        String evan = register("evan");
        jdbc.update("UPDATE users SET created_at = now() - INTERVAL '2 hours' WHERE username = 'evan'");
        source(evan, "reddit");
        String finn = register("finn");
        jdbc.update("INSERT INTO usage_opt_outs SELECT id FROM users WHERE username = 'finn'");
        source(finn, "reddit");

        UsageReport report = reports.report(today, 7);

        assertThat(report.sources()).containsExactly(
            new UsageReport.FunnelSource(SignUpSource.REDDIT, new UsageReport.Funnel(1, 1, 1, 1)),
            new UsageReport.FunnelSource(null, new UsageReport.Funnel(1, 0, 0, 0)));
        assertThat(report.funnel()).hasSize(UsageReportService.COHORT_WEEKS);
        call(post("/analytics/source").contentType(MediaType.APPLICATION_JSON).content("{}"), dora, WEB)
            .andExpect(status().isBadRequest());

        store.purgeBefore(today.plusDays(1));
        assertThat(store.sources()).isEmpty();
        source(dora, "x");
        for (String token : new String[] {dora, evan, finn}) {
            call(delete("/auth/me"), token, WEB).andExpect(status().isNoContent());
        }
        assertThat(store.sources()).isEmpty();
        jdbc.update("DELETE FROM usage_daily");
    }

    private void source(String token, String source) throws Exception {
        call(post("/analytics/source").contentType(MediaType.APPLICATION_JSON)
            .content("{\"source\":\"%s\"}".formatted(source)), token, WEB).andExpect(status().isNoContent());
    }

    /** Renaming an endpoint must not silently stop its feature from being counted. */
    @Test
    void everyCountedRouteExists() {
        Set<String> routes = mappings.getHandlerMethods().keySet().stream()
            .flatMap(info -> info.getMethodsCondition().getMethods().stream()
                .flatMap(m -> info.getPatternValues().stream().map(p -> m + " " + p)))
            .collect(Collectors.toSet());

        assertThat(routes).containsAll(Metric.BY_ROUTE.keySet());
    }

    private org.springframework.test.web.servlet.ResultActions call(MockHttpServletRequestBuilder request, String token,
                                                                    String userAgent) throws Exception {
        return mockMvc.perform(request.header("Authorization", "Bearer " + token).header("User-Agent", userAgent));
    }

    private String register(String name) throws Exception {
        String body = mockMvc.perform(post("/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"%s@example.com\",\"username\":\"%s\",\"password\":\"securepass123\"}"
                    .formatted(name, name)))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        JsonNode node = json.readTree(body);
        return node.get("accessToken").asText();
    }
}
