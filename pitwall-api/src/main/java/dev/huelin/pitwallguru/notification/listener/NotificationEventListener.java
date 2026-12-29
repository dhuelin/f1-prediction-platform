package dev.huelin.pitwallguru.notification.listener;

import dev.huelin.pitwallguru.common.events.SessionScoredEvent;
import dev.huelin.pitwallguru.notification.service.NotificationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

/** Pushes about results wait for the points, so "see how you scored" is true when it arrives (#376). */
@Component
public class NotificationEventListener {

    private static final Logger log = LoggerFactory.getLogger(NotificationEventListener.class);

    private final NotificationService notificationService;

    public NotificationEventListener(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @Async
    @EventListener
    public void onSessionScored(SessionScoredEvent event) {
        log.info("SessionScored: race={} session={} reason={}",
            event.raceId(), event.sessionType(), event.amendmentReason());
        String sessionType = event.sessionType().name();
        if (event.amendmentReason() == null) {
            notificationService.sendResultsPublished(event.raceId(), sessionType);
        } else {
            notificationService.sendScoreAmended(event.raceId(), sessionType, event.amendmentReason());
        }
    }
}
