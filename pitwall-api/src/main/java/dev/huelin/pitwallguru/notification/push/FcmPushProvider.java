package dev.huelin.pitwallguru.notification.push;

import com.google.api.core.ApiFutures;
import com.google.api.core.ApiFutureCallback;
import com.google.firebase.messaging.AndroidConfig;
import com.google.firebase.messaging.AndroidNotification;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.Message;
import com.google.firebase.messaging.Notification;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.google.common.util.concurrent.MoreExecutors;

import java.util.List;
import java.util.Map;

public class FcmPushProvider implements PushProvider {

    private static final Logger log = LoggerFactory.getLogger(FcmPushProvider.class);

    private final FirebaseMessaging messaging;

    public FcmPushProvider(FirebaseMessaging messaging) {
        this.messaging = messaging;
    }

    /**
     * The Android channel for a notification type: one per kind, so each can
     * be muted in the system settings. The app creates them
     * (mobile/src/notifications/push.ts). A build from before these channels
     * shows the push under Android's "Miscellaneous", so ship the Android
     * build before the server.
     */
    static String channelId(String type) {
        if (type == null) return "default";
        return switch (type) {
            case "PREDICTION_REMINDER" -> "prediction_reminder";
            case "RACE_START" -> "race_start";
            case "RESULTS_PUBLISHED" -> "results";
            case "SCORE_AMENDED" -> "score_amended";
            default -> "default";
        };
    }

    @Override
    public void send(List<String> tokens, PushPayload payload) {
        Notification notification = Notification.builder()
            .setTitle(payload.title())
            .setBody(payload.body())
            .build();

        Map<String, String> data = payload.data() != null ? payload.data() : Map.of();

        for (String token : tokens) {
            Message message = Message.builder()
                .setToken(token)
                .setNotification(notification)
                .setAndroidConfig(AndroidConfig.builder()
                    .setNotification(AndroidNotification.builder().setChannelId(channelId(data.get("type"))).build())
                    .build())
                .putAllData(data)
                .build();
            ApiFutures.addCallback(messaging.sendAsync(message), new ApiFutureCallback<>() {
                @Override
                public void onSuccess(String msgId) {
                    // fire-and-forget — success is silent
                }

                @Override
                public void onFailure(Throwable ex) {
                    log.error("FCM send failed for token {}", token, ex);
                }
            }, MoreExecutors.directExecutor());
        }
    }
}
