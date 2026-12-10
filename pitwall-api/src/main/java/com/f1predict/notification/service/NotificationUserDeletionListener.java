package com.f1predict.notification.service;

import com.f1predict.auth.api.UserDeletedEvent;
import com.f1predict.notification.repository.DeviceTokenRepository;
import com.f1predict.notification.repository.NotificationPreferencesRepository;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** Erases a deleted user's push tokens and notification preferences. */
@Component
public class NotificationUserDeletionListener {

    private final DeviceTokenRepository deviceTokenRepository;
    private final NotificationPreferencesRepository preferencesRepository;

    public NotificationUserDeletionListener(DeviceTokenRepository deviceTokenRepository,
                                            NotificationPreferencesRepository preferencesRepository) {
        this.deviceTokenRepository = deviceTokenRepository;
        this.preferencesRepository = preferencesRepository;
    }

    @EventListener
    public void onUserDeleted(UserDeletedEvent event) {
        deviceTokenRepository.deleteAll(deviceTokenRepository.findByUserId(event.userId()));
        preferencesRepository.findByUserId(event.userId()).ifPresent(preferencesRepository::delete);
    }
}
