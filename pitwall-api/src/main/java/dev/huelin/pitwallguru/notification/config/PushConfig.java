package dev.huelin.pitwallguru.notification.config;

import com.eatthepath.pushy.apns.ApnsClient;
import com.eatthepath.pushy.apns.ApnsClientBuilder;
import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import dev.huelin.pitwallguru.notification.push.ApnsPushProvider;
import dev.huelin.pitwallguru.notification.push.FcmPushProvider;
import dev.huelin.pitwallguru.notification.push.PushProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;

@Configuration
public class PushConfig {

    private static final Logger log = LoggerFactory.getLogger(PushConfig.class);

    @Value("${apns.team-id:}") private String apnsTeamId;
    @Value("${apns.key-id:}") private String apnsKeyId;
    @Value("${apns.bundle-id:dev.huelin.pitwallguru}") private String apnsBundleId;
    @Value("${apns.auth-key:}") private String apnsAuthKey;
    @Value("${apns.production:false}") private boolean apnsProduction;
    @Value("${fcm.credentials-json:}") private String fcmCredentialsJson;

    @Bean(name = "apnsProvider")
    public PushProvider apnsProvider() {
        if (apnsTeamId.isBlank() || apnsKeyId.isBlank() || apnsAuthKey.isBlank()) {
            log.warn("APNs credentials not configured — APNs push notifications disabled");
            return (tokens, payload) ->
                log.info("[APNS no-op] Would send '{}' to {} token(s)", payload.title(), tokens.size());
        }
        try {
            ApnsClient client = new ApnsClientBuilder()
                .setApnsServer(apnsProduction
                    ? ApnsClientBuilder.PRODUCTION_APNS_HOST
                    : ApnsClientBuilder.DEVELOPMENT_APNS_HOST)
                .setSigningKey(
                    com.eatthepath.pushy.apns.auth.ApnsSigningKey.loadFromInputStream(
                        new ByteArrayInputStream(credentialsBytes(apnsAuthKey)),
                        apnsTeamId, apnsKeyId))
                .build();
            return new ApnsPushProvider(client, apnsBundleId);
        } catch (Exception e) {
            log.error("Failed to initialise APNs client — falling back to no-op", e);
            return (tokens, payload) -> {};
        }
    }

    @Bean(name = "fcmProvider")
    public PushProvider fcmProvider() {
        if (fcmCredentialsJson.isBlank()) {
            log.warn("Firebase credentials not configured — FCM push notifications disabled");
            return (tokens, payload) ->
                log.info("[FCM no-op] Would send '{}' to {} token(s)", payload.title(), tokens.size());
        }
        try {
            GoogleCredentials credentials = GoogleCredentials.fromStream(
                new ByteArrayInputStream(credentialsBytes(fcmCredentialsJson)));
            FirebaseOptions options = FirebaseOptions.builder().setCredentials(credentials).build();
            FirebaseApp app;
            try {
                app = FirebaseApp.initializeApp(options);
            } catch (IllegalStateException alreadyInit) {
                app = FirebaseApp.getInstance();
            }
            return new FcmPushProvider(FirebaseMessaging.getInstance(app));
        } catch (Exception e) {
            log.error("Failed to initialise FCM client — falling back to no-op", e);
            return (tokens, payload) -> {};
        }
    }

    /**
     * A key as it is (Firebase's JSON, Apple's {@code .p8} text) or as base64 of it.
     * The server's {@code .env} carries base64: quotes, line breaks and {@code \n}
     * escapes would be mangled by env files and compose.
     */
    static byte[] credentialsBytes(String value) {
        String trimmed = value.strip();
        if (trimmed.startsWith("{") || trimmed.startsWith("-----BEGIN")) {
            return trimmed.getBytes(StandardCharsets.UTF_8);
        }
        return java.util.Base64.getDecoder().decode(trimmed);
    }
}
