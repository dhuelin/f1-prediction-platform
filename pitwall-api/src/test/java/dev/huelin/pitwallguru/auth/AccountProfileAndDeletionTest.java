package dev.huelin.pitwallguru.auth;

import dev.huelin.pitwallguru.auth.model.OAuthAccount;
import dev.huelin.pitwallguru.auth.repository.OAuthAccountRepository;
import dev.huelin.pitwallguru.auth.repository.UserRepository;
import dev.huelin.pitwallguru.league.model.League;
import dev.huelin.pitwallguru.league.model.LeagueMember;
import dev.huelin.pitwallguru.league.repository.LeagueMemberRepository;
import dev.huelin.pitwallguru.league.repository.LeagueRepository;
import dev.huelin.pitwallguru.notification.model.DeviceToken;
import dev.huelin.pitwallguru.notification.model.NotificationPreferences;
import dev.huelin.pitwallguru.notification.repository.DeviceTokenRepository;
import dev.huelin.pitwallguru.notification.repository.NotificationPreferencesRepository;
import dev.huelin.pitwallguru.prediction.model.Prediction;
import dev.huelin.pitwallguru.prediction.repository.PredictionRepository;
import dev.huelin.pitwallguru.scoring.model.LeagueStanding;
import dev.huelin.pitwallguru.scoring.model.RaceScore;
import dev.huelin.pitwallguru.scoring.repository.LeagueStandingRepository;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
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

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** #177 — PATCH /auth/profile and DELETE /auth/me (erases data in every domain). */
@SpringBootTest
// Calls the controllers as the edge filter would, with X-User-Id already set;
// EdgeFilterTest covers the filter itself.
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers
class AccountProfileAndDeletionTest {

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.rabbitmq.listener.simple.auto-startup", () -> "false");
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired MockMvc mockMvc;
    @Autowired UserRepository userRepository;
    @Autowired LeagueRepository leagueRepository;
    @Autowired LeagueMemberRepository memberRepository;
    @Autowired PredictionRepository predictionRepository;
    @Autowired RaceScoreRepository raceScoreRepository;
    @Autowired LeagueStandingRepository standingRepository;
    @Autowired DeviceTokenRepository deviceTokenRepository;
    @Autowired NotificationPreferencesRepository preferencesRepository;

    @MockitoBean dev.huelin.pitwallguru.auth.service.GoogleTokenVerifier googleTokenVerifier;
    @MockitoBean dev.huelin.pitwallguru.auth.service.AppleTokenVerifier appleTokenVerifier;
    @MockitoBean dev.huelin.pitwallguru.auth.service.AppleRevoker appleRevoker;
    @Autowired OAuthAccountRepository oauthAccountRepository;

    private UUID register(String username) throws Exception {
        mockMvc.perform(post("/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + username + "@example.com\",\"username\":\"" + username
                    + "\",\"password\":\"securepass123\"}"))
            .andExpect(status().isCreated());
        return userRepository.findByUsername(username).orElseThrow().getId();
    }

    private League league(String name, UUID admin) {
        League l = new League();
        l.setName(name);
        l.setAdminUserId(admin);
        return leagueRepository.save(l);
    }

    private void join(League l, UUID userId, Instant joinedAt) {
        LeagueMember m = new LeagueMember();
        m.setLeagueId(l.getId());
        m.setUserId(userId);
        m.setJoinedAt(joinedAt);
        memberRepository.save(m);
    }

    private void standing(League l, UUID userId, int points, int rank) {
        LeagueStanding s = new LeagueStanding();
        s.setLeagueId(l.getId());
        s.setUserId(userId);
        s.setTotalPoints(points);
        s.setRank(rank);
        s.setUpdatedAt(Instant.now());
        standingRepository.save(s);
        RaceScore r = new RaceScore();
        r.setLeagueId(l.getId());
        r.setUserId(userId);
        r.setRaceId("BAHRAIN_2027");
        r.setSessionType("RACE");
        r.setTotalPoints(points);
        raceScoreRepository.save(r);
    }

    @Test
    void updateProfile_changesUsername() throws Exception {
        UUID id = register("oldname");
        mockMvc.perform(patch("/auth/profile")
                .header("X-User-Id", id.toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"newname\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.username").value("newname"));
        assertThat(userRepository.findById(id).orElseThrow().getUsername()).isEqualTo("newname");
    }

    @Test
    void updateProfile_takenUsername_returns409() throws Exception {
        register("takenname");
        UUID id = register("someoneelse");
        mockMvc.perform(patch("/auth/profile")
                .header("X-User-Id", id.toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"takenname\"}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.field").value("username"));
    }

    @Test
    void updateProfile_tooShort_returns400() throws Exception {
        UUID id = register("shortcheck");
        mockMvc.perform(patch("/auth/profile")
                .header("X-User-Id", id.toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"ab\"}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void deleteAccount_erasesDataEverywhere_andHandsOverOrDeletesLeagues() throws Exception {
        UUID leaving = register("leaving");
        UUID staying = register("staying");
        UUID later = register("latecomer");

        League shared = league("Shared league", leaving);
        join(shared, leaving, Instant.parse("2026-01-01T00:00:00Z"));
        join(shared, staying, Instant.parse("2026-01-02T00:00:00Z"));
        join(shared, later, Instant.parse("2026-01-03T00:00:00Z"));
        standing(shared, leaving, 50, 1);
        standing(shared, staying, 30, 2);
        standing(shared, later, 10, 3);

        League solo = league("Solo league", leaving);
        join(solo, leaving, Instant.now());

        Prediction p = new Prediction();
        p.setUserId(leaving);
        p.setRaceId("BAHRAIN_2027");
        p.setSessionType("RACE");
        predictionRepository.save(p);
        deviceTokenRepository.save(new DeviceToken(leaving, "tok-1", DeviceToken.Platform.FCM));
        preferencesRepository.save(new NotificationPreferences(leaving));

        mockMvc.perform(delete("/auth/me").header("X-User-Id", leaving.toString()))
            .andExpect(status().isNoContent());

        assertThat(userRepository.findById(leaving)).isEmpty();
        assertThat(memberRepository.findByUserId(leaving)).isEmpty();
        assertThat(leagueRepository.findById(solo.getId())).isEmpty();
        // Admin passes to the longest-standing remaining member
        assertThat(leagueRepository.findById(shared.getId()).orElseThrow().getAdminUserId()).isEqualTo(staying);
        assertThat(predictionRepository.findByUserId(leaving)).isEmpty();
        assertThat(raceScoreRepository.findByUserId(leaving)).isEmpty();
        assertThat(standingRepository.findByUserId(leaving)).isEmpty();
        assertThat(standingRepository.findByUserIdAndLeagueId(staying, shared.getId()).orElseThrow().getRank()).isEqualTo(1);
        assertThat(standingRepository.findByUserIdAndLeagueId(later, shared.getId()).orElseThrow().getRank()).isEqualTo(2);
        assertThat(deviceTokenRepository.findByUserId(leaving)).isEmpty();
        assertThat(preferencesRepository.findByUserId(leaving)).isEmpty();
        // Other users are untouched
        assertThat(userRepository.findById(staying)).isPresent();
        assertThat(memberRepository.findByUserId(staying)).hasSize(1);
    }

    @Test
    void deleteAccount_unknownUser_returns404() throws Exception {
        mockMvc.perform(delete("/auth/me").header("X-User-Id", UUID.randomUUID().toString()))
            .andExpect(status().isNotFound());
    }

    private void linkApple(UUID userId, String subject) {
        OAuthAccount link = new OAuthAccount();
        link.setUser(userRepository.findById(userId).orElseThrow());
        link.setProvider(OAuthAccount.OAuthProvider.APPLE);
        link.setProviderSubject(subject);
        oauthAccountRepository.save(link);
    }

    @Test
    void deleteAccount_withAnAppleCode_revokesAfterTheAccountIsGone() throws Exception {
        UUID id = register("applefan");
        mockMvc.perform(get("/auth/me").header("X-User-Id", id.toString()))
            .andExpect(jsonPath("$.appleLinked").value(false));
        linkApple(id, "apple-sub-1");
        mockMvc.perform(get("/auth/me").header("X-User-Id", id.toString()))
            .andExpect(jsonPath("$.appleLinked").value(true));
        doAnswer(call -> {
            assertThat(userRepository.findById(id)).isEmpty();
            return null;
        }).when(appleRevoker).revoke(any(), any());

        mockMvc.perform(delete("/auth/me").header("X-User-Id", id.toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"appleAuthorizationCode\":\"c0de\"}"))
            .andExpect(status().isNoContent());

        verify(appleRevoker).revoke("c0de", Set.of("apple-sub-1"));
    }

    @Test
    void deleteAccount_withoutALinkToApple_neverAsksApple() throws Exception {
        UUID id = register("noapple");
        mockMvc.perform(delete("/auth/me").header("X-User-Id", id.toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"appleAuthorizationCode\":\"c0de\"}"))
            .andExpect(status().isNoContent());
        verifyNoInteractions(appleRevoker);
    }
}
