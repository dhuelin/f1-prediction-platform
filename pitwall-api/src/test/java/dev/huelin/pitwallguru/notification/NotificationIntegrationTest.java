package dev.huelin.pitwallguru.notification;

import dev.huelin.pitwallguru.notification.repository.DeviceTokenRepository;
import dev.huelin.pitwallguru.notification.repository.NotificationPreferencesRepository;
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

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

// The scheduled reminder run is off; tests call PredictionReminderJob.run() themselves.
@SpringBootTest(properties = "pitwall.reminders.scheduled=false")
// The edge filter (JWT -> X-User-Id) runs in front of the app in production;
// these tests call the controllers as it would, with X-User-Id already set.
// EdgeFilterTest covers the filter itself.
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers
class NotificationIntegrationTest {

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry r) {
        r.add("spring.datasource.url", postgres::getJdbcUrl);
        r.add("spring.datasource.username", postgres::getUsername);
        r.add("spring.datasource.password", postgres::getPassword);
        // Disable listener containers — tests call service methods directly, no broker needed
    }

    @Autowired MockMvc mockMvc;
    @Autowired DeviceTokenRepository tokenRepository;
    @Autowired NotificationPreferencesRepository preferencesRepository;
    @MockitoBean dev.huelin.pitwallguru.notification.push.PushDispatcher pushDispatcher;
    @Autowired dev.huelin.pitwallguru.notification.service.NotificationService notificationService;
    @Autowired dev.huelin.pitwallguru.notification.service.PredictionReminderJob reminderJob;
    @Autowired dev.huelin.pitwallguru.notification.service.RaceStartJob raceStartJob;
    @Autowired dev.huelin.pitwallguru.f1data.repository.RaceRepository raceRepository;
    @Autowired dev.huelin.pitwallguru.prediction.repository.PredictionRepository predictionRepository;
    @Autowired org.springframework.context.ApplicationEventPublisher events;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;

    private final UUID userId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        tokenRepository.deleteAll();
        preferencesRepository.deleteAll();
    }

    @Test
    void registerToken_returns201_andPersists() throws Exception {
        mockMvc.perform(post("/notifications/devices")
                .header("X-User-Id", userId.toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"token":"abc123","platform":"FCM"}
                    """))
            .andExpect(status().isCreated());

        assertThat(tokenRepository.findByUserId(userId)).hasSize(1);
    }

    @Test
    void registerToken_duplicate_isIdempotent() throws Exception {
        String body = "{\"token\":\"abc123\",\"platform\":\"FCM\"}";
        mockMvc.perform(post("/notifications/devices")
                .header("X-User-Id", userId.toString())
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isCreated());
        mockMvc.perform(post("/notifications/devices")
                .header("X-User-Id", userId.toString())
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isCreated());

        assertThat(tokenRepository.findByUserId(userId)).hasSize(1);
    }

    @Test
    void registerToken_movesDeviceToTheLatestUser() throws Exception {
        UUID previousUser = UUID.randomUUID();
        String body = "{\"token\":\"shared-device\",\"platform\":\"APNS\"}";
        mockMvc.perform(post("/notifications/devices")
                .header("X-User-Id", previousUser.toString())
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isCreated());
        mockMvc.perform(post("/notifications/devices")
                .header("X-User-Id", userId.toString())
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isCreated());

        assertThat(tokenRepository.findByUserId(previousUser)).isEmpty();
        assertThat(tokenRepository.findByUserId(userId)).hasSize(1);
    }

    @Test
    void deleteToken_removes_fromDb() throws Exception {
        mockMvc.perform(post("/notifications/devices")
                .header("X-User-Id", userId.toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"token\":\"delete-me\",\"platform\":\"APNS\"}"))
            .andExpect(status().isCreated());

        mockMvc.perform(delete("/notifications/devices/delete-me")
                .header("X-User-Id", userId.toString()))
            .andExpect(status().isNoContent());

        assertThat(tokenRepository.findByUserId(userId)).isEmpty();
    }

    @Test
    void getPreferences_returnsDefaults_whenNotSet() throws Exception {
        mockMvc.perform(get("/notifications/preferences")
                .header("X-User-Id", userId.toString()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.predictionReminder").value(true))
            .andExpect(jsonPath("$.raceStart").value(true))
            .andExpect(jsonPath("$.resultsPublished").value(true))
            .andExpect(jsonPath("$.scoreAmended").value(true));
    }

    @Test
    void putPreferences_updatesAndReturns() throws Exception {
        mockMvc.perform(put("/notifications/preferences")
                .header("X-User-Id", userId.toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"predictionReminder":false,"raceStart":true,
                     "resultsPublished":true,"scoreAmended":false}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.predictionReminder").value(false))
            .andExpect(jsonPath("$.scoreAmended").value(false));

        // Verify persisted
        var stored = preferencesRepository.findByUserId(userId);
        assertThat(stored).isPresent();
        assertThat(stored.get().isPredictionReminder()).isFalse();
        assertThat(stored.get().isScoreAmended()).isFalse();
    }

    @Test
    void preLockReminder_skipsUsersWithPrefDisabled() {
        tokenRepository.save(new dev.huelin.pitwallguru.notification.model.DeviceToken(
            userId, "tok2", dev.huelin.pitwallguru.notification.model.DeviceToken.Platform.APNS));
        var prefs = new dev.huelin.pitwallguru.notification.model.NotificationPreferences(userId);
        prefs.update(false, true, true, true);
        preferencesRepository.save(prefs);

        notificationService.sendPredictionReminder(
            notificationService.predictionReminderRecipients(java.util.Set.of()), "2026-05", "Test Race", "RACE");

        org.mockito.Mockito.verify(pushDispatcher, org.mockito.Mockito.never())
            .dispatch(org.mockito.Mockito.anyList(), org.mockito.Mockito.any());
    }

    @Test
    void predictionLocked_sendsNothing() {
        tokenRepository.save(new dev.huelin.pitwallguru.notification.model.DeviceToken(
            userId, "tok-lock", dev.huelin.pitwallguru.notification.model.DeviceToken.Platform.FCM));

        events.publishEvent(new dev.huelin.pitwallguru.common.events.PredictionLockedEvent(
            "2026-05", dev.huelin.pitwallguru.common.events.SessionCompleteEvent.SessionType.QUALIFYING, 3));

        org.mockito.Mockito.verify(pushDispatcher, org.mockito.Mockito.never())
            .dispatch(org.mockito.Mockito.anyList(), org.mockito.Mockito.any());
    }

    @Test
    void preLockReminder_onlyPlayersWithoutPrediction_exactlyOnceInsideWindow() {
        java.time.Instant now = java.time.Instant.now();
        String raceId = "2099-" + UUID.randomUUID().toString().substring(0, 8);
        var race = new dev.huelin.pitwallguru.f1data.model.Race();
        race.setId(raceId);
        race.setSeason(2099);
        race.setRound(1);
        race.setRaceName("Test Race");
        race.setCircuitName("Test Circuit");
        race.setCountry("Testland");
        race.setRaceDate(now.plus(java.time.Duration.ofDays(1)));
        race.setQualifyingDeadline(now.plus(java.time.Duration.ofMinutes(120)));
        raceRepository.save(race);

        UUID predicted = UUID.randomUUID();
        var prediction = new dev.huelin.pitwallguru.prediction.model.Prediction();
        prediction.setUserId(predicted);
        prediction.setRaceId(raceId);
        prediction.setSessionType("RACE");
        predictionRepository.save(prediction);

        tokenRepository.save(new dev.huelin.pitwallguru.notification.model.DeviceToken(
            predicted, "tok-predicted", dev.huelin.pitwallguru.notification.model.DeviceToken.Platform.FCM));
        tokenRepository.save(new dev.huelin.pitwallguru.notification.model.DeviceToken(
            userId, "tok-missing", dev.huelin.pitwallguru.notification.model.DeviceToken.Platform.FCM));

        try {
            reminderJob.run();
            reminderJob.run();

            org.mockito.Mockito.verify(pushDispatcher, org.mockito.Mockito.times(1)).dispatch(
                org.mockito.Mockito.argThat(tokens -> tokens.size() == 1
                    && tokens.get(0).getToken().equals("tok-missing")),
                org.mockito.Mockito.argThat(p -> p.title().equals("Predictions lock in 2 hours")
                    && p.data().get("raceId").equals(raceId)
                    && p.body().contains("Test Race")));
        } finally {
            predictionRepository.delete(prediction);
            raceRepository.delete(race);
            jdbc.update("DELETE FROM prediction_reminders WHERE race_id = ?", raceId);
        }
    }

    @Test
    void preLockReminder_notSentOutsideWindow() {
        java.time.Instant now = java.time.Instant.now();
        String raceId = "2099-" + UUID.randomUUID().toString().substring(0, 8);
        var race = new dev.huelin.pitwallguru.f1data.model.Race();
        race.setId(raceId);
        race.setSeason(2099);
        race.setRound(2);
        race.setRaceName("Later Race");
        race.setCircuitName("Test Circuit");
        race.setCountry("Testland");
        race.setRaceDate(now.plus(java.time.Duration.ofDays(1)));
        race.setQualifyingDeadline(now.plus(java.time.Duration.ofHours(5)));
        raceRepository.save(race);
        tokenRepository.save(new dev.huelin.pitwallguru.notification.model.DeviceToken(
            userId, "tok-later", dev.huelin.pitwallguru.notification.model.DeviceToken.Platform.FCM));

        try {
            reminderJob.run();
            org.mockito.Mockito.verify(pushDispatcher, org.mockito.Mockito.never())
                .dispatch(org.mockito.Mockito.anyList(), org.mockito.Mockito.any());
        } finally {
            raceRepository.delete(race);
        }
    }

    @Test
    void onRaceResultFinal_sendsResultsPublished() {
        tokenRepository.save(new dev.huelin.pitwallguru.notification.model.DeviceToken(
            userId, "tok3", dev.huelin.pitwallguru.notification.model.DeviceToken.Platform.FCM));

        notificationService.sendResultsPublished("2026-06", "RACE");

        org.mockito.Mockito.verify(pushDispatcher).dispatch(
            org.mockito.Mockito.anyList(),
            org.mockito.Mockito.argThat(p -> p.title().equals("Results are in!")
                && p.data().get("type").equals("RESULTS_PUBLISHED")));
    }

    @Test
    void onResultAmended_sendsScoreAmended() {
        tokenRepository.save(new dev.huelin.pitwallguru.notification.model.DeviceToken(
            userId, "tok4", dev.huelin.pitwallguru.notification.model.DeviceToken.Platform.APNS));

        notificationService.sendScoreAmended("2026-06", "RACE", "POST_RACE_DSQ");

        org.mockito.Mockito.verify(pushDispatcher).dispatch(
            org.mockito.Mockito.anyList(),
            org.mockito.Mockito.argThat(p -> p.title().equals("Scores updated")
                && p.data().get("raceId").equals("2026-06")));
    }

    @Test
    void noTokensRegistered_noPushDispatched() {
        // tokenRepository is empty after setUp()
        notificationService.sendResultsPublished("2026-07", "RACE");
        org.mockito.Mockito.verify(pushDispatcher, org.mockito.Mockito.never())
            .dispatch(org.mockito.Mockito.anyList(), org.mockito.Mockito.any());
    }

    @Test
    void raceStart_onceAtTheStart_withTheRaceName() {
        Instant now = Instant.now();
        String starting = race("Bahrain Grand Prix", now.minusSeconds(30));
        String later = race("Later Grand Prix", now.plus(Duration.ofHours(20)));   // Saturday evening
        String over = race("Earlier Grand Prix", now.minus(Duration.ofHours(1)));
        tokenRepository.save(new dev.huelin.pitwallguru.notification.model.DeviceToken(
            userId, "tok5", dev.huelin.pitwallguru.notification.model.DeviceToken.Platform.FCM));
        try {
            raceStartJob.run();
            raceStartJob.run();

            var sent = org.mockito.ArgumentCaptor.forClass(dev.huelin.pitwallguru.notification.push.PushPayload.class);
            org.mockito.Mockito.verify(pushDispatcher, org.mockito.Mockito.times(1))
                .dispatch(org.mockito.Mockito.anyList(), sent.capture());
            assertThat(sent.getValue().body())
                .isEqualTo("The Bahrain Grand Prix is starting. Points appear once the results are in.");
            assertThat(sent.getValue().data()).containsEntry("type", "RACE_START").containsEntry("raceId", starting);
        } finally {
            dropRaces(starting, later, over);
        }
    }

    @Test
    void qualifyingResults_sendNoRaceDayPush() throws Exception {
        tokenRepository.save(new dev.huelin.pitwallguru.notification.model.DeviceToken(
            userId, "tok6", dev.huelin.pitwallguru.notification.model.DeviceToken.Platform.FCM));

        events.publishEvent(new dev.huelin.pitwallguru.common.events.SessionCompleteEvent(
            "2026-06", dev.huelin.pitwallguru.common.events.SessionCompleteEvent.SessionType.QUALIFYING, "2026", 6));

        org.mockito.Mockito.verify(pushDispatcher, org.mockito.Mockito.after(500).never())
            .dispatch(org.mockito.Mockito.anyList(), org.mockito.Mockito.any());
    }

    @Test
    void sprintAndRaceResults_readDifferently_andNeverShowTheRaceId() {
        String raceId = race("Bahrain Grand Prix", Instant.now().plus(Duration.ofDays(1)));
        tokenRepository.save(new dev.huelin.pitwallguru.notification.model.DeviceToken(
            userId, "tok7", dev.huelin.pitwallguru.notification.model.DeviceToken.Platform.FCM));
        try {
            notificationService.sendResultsPublished(raceId, "SPRINT");
            notificationService.sendResultsPublished(raceId, "RACE");
            notificationService.sendScoreAmended(raceId, "SPRINT", "POST_RACE_DSQ");

            var sent = org.mockito.ArgumentCaptor.forClass(dev.huelin.pitwallguru.notification.push.PushPayload.class);
            org.mockito.Mockito.verify(pushDispatcher, org.mockito.Mockito.times(3))
                .dispatch(org.mockito.Mockito.anyList(), sent.capture());
            assertThat(sent.getAllValues()).extracting(p -> p.title() + " " + p.body()).containsExactly(
                "Sprint results are in! The points for the Bahrain Grand Prix sprint are ready. See how you scored.",
                "Results are in! The points for the Bahrain Grand Prix are ready. See how you scored.",
                "Scores updated A driver was disqualified from the Bahrain Grand Prix sprint. Your score may have changed.");
        } finally {
            dropRaces(raceId);
        }
    }

    private int round = 100;

    private String race(String name, Instant start) {
        String raceId = "2099-" + UUID.randomUUID().toString().substring(0, 8);
        jdbc.update("INSERT INTO races (id, season, round, race_name, circuit_name, country, race_date) "
            + "VALUES (?, 2099, ?, ?, 'Test Circuit', 'Testland', ?)", raceId, ++round, name, java.sql.Timestamp.from(start));
        jdbc.update("INSERT INTO sessions (id, race_id, session_type, scheduled_at) VALUES (?, ?, 'RACE', ?)",
            UUID.randomUUID(), raceId, java.sql.Timestamp.from(start));
        return raceId;
    }

    private void dropRaces(String... raceIds) {
        for (String id : raceIds) {
            jdbc.update("DELETE FROM sessions WHERE race_id = ?", id);
            jdbc.update("DELETE FROM races WHERE id = ?", id);
            jdbc.update("DELETE FROM prediction_reminders WHERE race_id = ?", id);
        }
    }
}
