package com.f1predict.notification.push;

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
                // The channel the app creates (mobile/src/notifications/push.ts);
                // without it Android files the push under "Miscellaneous".
                .setAndroidConfig(AndroidConfig.builder()
                    .setNotification(AndroidNotification.builder().setChannelId("default").build())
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
