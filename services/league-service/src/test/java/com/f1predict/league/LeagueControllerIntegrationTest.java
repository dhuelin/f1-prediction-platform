package com.f1predict.league;

import com.f1predict.league.repository.LeagueMemberRepository;
import com.f1predict.league.repository.LeagueRepository;
import com.f1predict.league.repository.ScoringConfigRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class LeagueControllerIntegrationTest {

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("spring.rabbitmq.host", () -> "localhost");
        registry.add("spring.rabbitmq.port", () -> "5672");
    }

    @MockBean
    RabbitTemplate rabbitTemplate;

    @MockBean
    com.f1predict.league.client.AuthClient authClient;

    @Autowired MockMvc mockMvc;
    @Autowired LeagueRepository leagueRepository;
    @Autowired LeagueMemberRepository memberRepository;
    @Autowired ScoringConfigRepository configRepository;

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

        mockMvc.perform(get("/leagues/" + leagueId + "/config"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.predictionDepth").value(10))
            .andExpect(jsonPath("$.exactPositionPoints").value(10));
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

    private String createLeague(String name) throws Exception {
        String response = mockMvc.perform(post("/leagues")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId)
                .content("{\"name\":\"" + name + "\"}"))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        return response.replaceAll(".*\"id\":\"([^\"]+)\".*", "$1");
    }

    @Test
    void internalMembers_listsEveryMemberWithCatchUpPoints() throws Exception {
        String leagueId = createLeague("Internal Members League");
        mockMvc.perform(post("/leagues/" + leagueId + "/join")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", memberId))
            .andExpect(status().isCreated());

        mockMvc.perform(get("/leagues/" + leagueId + "/internal/members"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[*].userId", org.hamcrest.Matchers.containsInAnyOrder(
                adminId.toString(), memberId.toString())))
            .andExpect(jsonPath("$[0].catchUpPoints").isNumber());
    }

    @Test
    void internalMembers_unknownLeague_returns404() throws Exception {
        mockMvc.perform(get("/leagues/" + UUID.randomUUID() + "/internal/members"))
            .andExpect(status().isNotFound());
    }

    @Test
    void internalConfig_returnsStructuredJsonAndVersionForRace() throws Exception {
        String leagueId = createLeague("Internal Config League");
        mockMvc.perform(put("/leagues/" + leagueId + "/config?nextRace=5")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", adminId)
                .content("""
                    {"predictionDepth":5,"exactPositionPoints":10,"inRangePoints":1}
                    """))
            .andExpect(status().isOk());

        // Race 3 still uses the original config
        mockMvc.perform(get("/leagues/" + leagueId + "/internal/config?raceNumber=3"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.effectiveFromRace").value(1))
            .andExpect(jsonPath("$.predictionDepth").value(10))
            .andExpect(jsonPath("$.offsetTiers[0].offset").value(1))
            .andExpect(jsonPath("$.offsetTiers[0].points").value(7))
            .andExpect(jsonPath("$.activeBets.fastestLap").value(true));

        // From race 5 the new config applies
        mockMvc.perform(get("/leagues/" + leagueId + "/internal/config?raceNumber=5"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.effectiveFromRace").value(5))
            .andExpect(jsonPath("$.predictionDepth").value(5));
    }

    @Test
    void getMembers_returnsAdminFirstWithUsernames() throws Exception {
        String leagueId = createLeague("Members League");
        mockMvc.perform(post("/leagues/" + leagueId + "/join")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", memberId))
            .andExpect(status().isCreated());
        org.mockito.Mockito.when(authClient.getUsernames(org.mockito.ArgumentMatchers.anyCollection()))
            .thenReturn(java.util.Map.of(adminId, "boss", memberId, "rookie"));

        mockMvc.perform(get("/leagues/" + leagueId + "/members").header("X-User-Id", memberId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].userId").value(adminId.toString()))
            .andExpect(jsonPath("$[0].username").value("boss"))
            .andExpect(jsonPath("$[0].isAdmin").value(true))
            .andExpect(jsonPath("$[0].admin").doesNotExist())
            .andExpect(jsonPath("$[0].joinedAt").isNotEmpty())
            .andExpect(jsonPath("$[1].username").value("rookie"))
            .andExpect(jsonPath("$[1].isAdmin").value(false));
    }

    @Test
    void getMembers_authUnavailable_stillReturnsMembersWithoutNames() throws Exception {
        String leagueId = createLeague("Members No Auth League");
        org.mockito.Mockito.when(authClient.getUsernames(org.mockito.ArgumentMatchers.anyCollection()))
            .thenReturn(java.util.Map.of());

        mockMvc.perform(get("/leagues/" + leagueId + "/members").header("X-User-Id", adminId))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].userId").value(adminId.toString()))
            .andExpect(jsonPath("$[0].username").doesNotExist());
    }

    @Test
    void getMembers_nonMember_returns403() throws Exception {
        String leagueId = createLeague("Members Private League");
        mockMvc.perform(get("/leagues/" + leagueId + "/members").header("X-User-Id", UUID.randomUUID()))
            .andExpect(status().isForbidden());
    }

    @Test
    void getMembers_unknownLeague_returns404() throws Exception {
        mockMvc.perform(get("/leagues/" + UUID.randomUUID() + "/members").header("X-User-Id", adminId))
            .andExpect(status().isNotFound());
    }
}
