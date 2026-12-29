package dev.huelin.pitwallguru.league;

import dev.huelin.pitwallguru.league.dto.CreateLeagueRequest;
import dev.huelin.pitwallguru.league.dto.UpdateScoringConfigRequest;
import dev.huelin.pitwallguru.league.repository.LeagueMemberRepository;
import dev.huelin.pitwallguru.league.service.LeagueService;
import dev.huelin.pitwallguru.league.repository.LeagueRepository;
import dev.huelin.pitwallguru.league.repository.ScoringConfigRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
// The edge filter (JWT -> X-User-Id) runs in front of the app in production;
// these tests call the controllers as it would, with X-User-Id already set.
// EdgeFilterTest covers the filter itself.
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers
class LeagueControllerIntegrationTest {

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired MockMvc mockMvc;
    @Autowired LeagueRepository leagueRepository;
    @Autowired LeagueMemberRepository memberRepository;
    @Autowired ScoringConfigRepository configRepository;
    @Autowired LeagueService leagueService;

    private final UUID adminId = UUID.randomUUID();
    private final UUID memberId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        configRepository.deleteAll();
        memberRepository.deleteAll();
        leagueRepository.deleteAll();
    }

    @Test
    void createPublicLeague_returns201() throws Exception {
        mockMvc.perform(post("/leagues")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId)
                .content("""
                    {"name":"Test League","visibility":"PUBLIC"}
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.name").value("Test League"))
            .andExpect(jsonPath("$.visibility").value("PUBLIC"))
            .andExpect(jsonPath("$.memberCount").value(1));
    }

    @Test
    void createLeague_duplicateName_returns409() throws Exception {
        mockMvc.perform(post("/leagues")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId)
                .content("""
                    {"name":"Dupe League"}
                    """))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/leagues")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", UUID.randomUUID())
                .content("""
                    {"name":"Dupe League"}
                    """))
            .andExpect(status().isConflict());
    }

    @Test
    void createPrivateLeague_returnsInviteCodeToAdmin() throws Exception {
        mockMvc.perform(post("/leagues")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId)
                .content("""
                    {"name":"Private League","visibility":"PRIVATE"}
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.inviteCode").isNotEmpty());
    }

    @Test
    void joinPublicLeague_returns201() throws Exception {
        // Create league
        String response = mockMvc.perform(post("/leagues")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId)
                .content("""
                    {"name":"Join Test League"}
                    """))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();

        String leagueId = response.replaceAll(".*\"id\":\"([^\"]+)\".*", "$1");

        mockMvc.perform(post("/leagues/" + leagueId + "/join")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", memberId))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.memberCount").value(2));
    }

    @Test
    void joinLeague_alreadyMember_returns409() throws Exception {
        String response = mockMvc.perform(post("/leagues")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId)
                .content("""
                    {"name":"Dupe Member League"}
                    """))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();

        String leagueId = response.replaceAll(".*\"id\":\"([^\"]+)\".*", "$1");

        mockMvc.perform(post("/leagues/" + leagueId + "/join")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId))
            .andExpect(status().isConflict());
    }

    @Test
    void getScoringConfig_returnsDefaults() throws Exception {
        String response = mockMvc.perform(post("/leagues")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId)
                .content("""
                    {"name":"Config League"}
                    """))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();

        String leagueId = response.replaceAll(".*\"id\":\"([^\"]+)\".*", "$1");

        mockMvc.perform(get("/leagues/" + leagueId + "/config").header("X-User-Id", adminId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.predictionDepth").value(10))
            .andExpect(jsonPath("$.exactPositionPoints").value(10));
    }

    @Test
    void getScoringConfig_privateLeague_nonMember_returns403() throws Exception {
        String response = mockMvc.perform(post("/leagues")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId)
                .content("""
                    {"name":"Private Config League","visibility":"PRIVATE"}
                    """))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String leagueId = response.replaceAll(".*\"id\":\"([^\"]+)\".*", "$1");

        UUID outsider = UUID.randomUUID();
        mockMvc.perform(get("/leagues/" + leagueId + "/config").header("X-User-Id", outsider))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/leagues/" + leagueId).header("X-User-Id", outsider))
            .andExpect(status().isForbidden());
        // Members (the creator is one) still read both.
        mockMvc.perform(get("/leagues/" + leagueId + "/config").header("X-User-Id", adminId))
            .andExpect(status().isOk());
        mockMvc.perform(get("/leagues/" + leagueId).header("X-User-Id", adminId))
            .andExpect(status().isOk());
    }

    @Test
    void publicLeague_readableByNonMember() throws Exception {
        String response = mockMvc.perform(post("/leagues")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId)
                .content("""
                    {"name":"Public Config League","visibility":"PUBLIC"}
                    """))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String leagueId = response.replaceAll(".*\"id\":\"([^\"]+)\".*", "$1");
        UUID outsider = UUID.randomUUID();
        mockMvc.perform(get("/leagues/" + leagueId + "/config").header("X-User-Id", outsider))
            .andExpect(status().isOk());
        mockMvc.perform(get("/leagues/" + leagueId).header("X-User-Id", outsider))
            .andExpect(status().isOk());
    }

    @Test
    void updateConfig_nonAdmin_returns403() throws Exception {
        String response = mockMvc.perform(post("/leagues")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId)
                .content("""
                    {"name":"Config403 League"}
                    """))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();

        String leagueId = response.replaceAll(".*\"id\":\"([^\"]+)\".*", "$1");

        mockMvc.perform(put("/leagues/" + leagueId + "/config?nextRace=2")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", UUID.randomUUID())
                .content("""
                    {"predictionDepth":5,"exactPositionPoints":8,"inRangePoints":1}
                    """))
            .andExpect(status().isForbidden());
    }

    @Test
    void updateConfig_twiceBeforeTheSameRace_keepsTheLatest() throws Exception {
        String response = mockMvc.perform(post("/leagues")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId)
                .content("""
                    {"name":"Config Twice League"}
                    """))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String leagueId = response.replaceAll(".*\"id\":\"([^\"]+)\".*", "$1");

        for (int depth : new int[] {5, 7}) {
            mockMvc.perform(put("/leagues/" + leagueId + "/config?nextRace=3")
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("X-User-Id", adminId)
                    .content("{\"predictionDepth\":" + depth + ",\"exactPositionPoints\":8,\"inRangePoints\":1,\"sprintScoringEnabled\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.predictionDepth").value(depth))
                .andExpect(jsonPath("$.effectiveFromRace").value(3));
        }
        mockMvc.perform(get("/leagues/" + leagueId + "/config").header("X-User-Id", adminId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.predictionDepth").value(7))
            .andExpect(jsonPath("$.sprintScoringEnabled").value(false));
    }

    @Test
    void removeMember_nonAdmin_returns403() throws Exception {
        String response = mockMvc.perform(post("/leagues")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId)
                .content("""
                    {"name":"Remove403 League"}
                    """))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();

        String leagueId = response.replaceAll(".*\"id\":\"([^\"]+)\".*", "$1");

        mockMvc.perform(delete("/leagues/" + leagueId + "/members/" + memberId)
                .header("X-User-Id", UUID.randomUUID()))
            .andExpect(status().isForbidden());
    }

    @Test
    void transferAdmin_updatesAdminUserId() throws Exception {
        // Create league
        String response = mockMvc.perform(post("/leagues")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId)
                .content("""
                    {"name":"Transfer League"}
                    """))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();

        String leagueId = response.replaceAll(".*\"id\":\"([^\"]+)\".*", "$1");

        // Add new admin as member first
        mockMvc.perform(post("/leagues/" + leagueId + "/join")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", memberId))
            .andExpect(status().isCreated());

        // Transfer admin
        mockMvc.perform(post("/leagues/" + leagueId + "/admin/transfer/" + memberId)
                .header("X-User-Id", adminId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.adminUserId").value(memberId.toString()));
    }

    /** #298: a change made between seasons is next season's version, last season's rules stay. */
    @Test
    void ruleChangeForNextSeason_keepsLastSeasonsRules() {
        UUID leagueId = leagueService.createLeague(adminId, new CreateLeagueRequest("Seasons League", "PUBLIC")).id();
        var first = configRepository.findAll().get(0);
        first.setEffectiveFromSeason(2026);
        configRepository.save(first);
        leagueService.updateConfig(leagueId, adminId,
            new UpdateScoringConfigRequest(10, 8, null, 1, null, null, null, null, null, null), 2026, 12);

        leagueService.updateConfig(leagueId, adminId,
            new UpdateScoringConfigRequest(5, 12, null, 1, null, null, null, null, null, null), 2027, 1);

        assertThat(configRepository.findAll()).hasSize(3);
        assertThat(leagueService.getConfig(leagueId).predictionDepth()).isEqualTo(5);
        assertThat(leagueService.getConfig(leagueId).effectiveFromSeason()).isEqualTo(2027);
        assertThat(leagueService.getEffectiveConfig(leagueId, 2026, 3).orElseThrow().exactPositionPoints()).isEqualTo(10);
        assertThat(leagueService.getEffectiveConfig(leagueId, 2026, 24).orElseThrow().exactPositionPoints()).isEqualTo(8);
        assertThat(leagueService.getEffectiveConfig(leagueId, 2027, 5).orElseThrow().exactPositionPoints()).isEqualTo(12);
    }

    @Test
    void updateConfig_refusesRulesThatScoringCannotRead() throws Exception {
        UUID leagueId = leagueService.createLeague(adminId, new CreateLeagueRequest("Rules League", "PUBLIC")).id();
        for (String extra : new String[] {
                "\"offsetTiers\":\"[null]\"",
                "\"offsetTiers\":\"not json\"",
                "\"offsetTiers\":\"[{\\\"offset\\\":1,\\\"points\\\":2147483647}]\"",
                "\"activeBets\":\"[]\"",
                "\"exactPositionPoints\":2147483647"}) {
            String exact = extra.startsWith("\"exact") ? "" : "\"exactPositionPoints\":10,";
            int code = mockMvc.perform(put("/leagues/" + leagueId + "/config?nextRace=24")
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("X-User-Id", adminId)
                    .content("{\"predictionDepth\":10," + exact + "\"inRangePoints\":1," + extra + "}"))
                .andReturn().getResponse().getStatus();
            assertThat(code).as(extra).isIn(400, 422);
        }
    }
}
