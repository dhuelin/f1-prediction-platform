package dev.huelin.pitwallguru.notification.service;

import dev.huelin.pitwallguru.auth.api.UserDeletedEvent;
import dev.huelin.pitwallguru.notification.repository.DeviceTokenRepository;
import dev.huelin.pitwallguru.notification.repository.NotificationPreferencesRepository;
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
