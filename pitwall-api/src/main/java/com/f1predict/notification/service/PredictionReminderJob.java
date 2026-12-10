package com.f1predict.notification.service;

import com.f1predict.integration.f1data.F1DataClient;
import com.f1predict.integration.f1data.PredictionDeadline;
import com.f1predict.notification.model.DeviceToken;
import com.f1predict.notification.repository.PredictionReminderLog;
import com.f1predict.prediction.api.PredictionDirectory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Reminds players who have not predicted yet, about 2 hours before predictions
 * for a session lock (#208). Runs every 5 minutes; a session is picked up while
 * its deadline is 1h45 to 2h15 away and is reminded at most once: recipients
 * are worked out first, then the session is claimed, then the push goes out.
 */
@Component
public class PredictionReminderJob {

    static final Duration WINDOW_START = Duration.ofMinutes(105);
    static final Duration WINDOW_END = Duration.ofMinutes(135);

    private static final Logger log = LoggerFactory.getLogger(PredictionReminderJob.class);

    private final F1DataClient f1Data;
    private final PredictionDirectory predictions;
    private final PredictionReminderLog reminderLog;
    private final NotificationService notificationService;
    private final Clock clock;
    private final boolean scheduled;

    public PredictionReminderJob(F1DataClient f1Data, PredictionDirectory predictions,
                                 PredictionReminderLog reminderLog,
                                 NotificationService notificationService, Clock clock,
                                 @Value("${pitwall.reminders.scheduled:true}") boolean scheduled) {
        this.scheduled = scheduled;
        this.f1Data = f1Data;
        this.predictions = predictions;
        this.reminderLog = reminderLog;
        this.notificationService = notificationService;
        this.clock = clock;
    }

    @Scheduled(fixedDelay = 300_000, initialDelay = 60_000)
    void scheduledRun() {
        if (scheduled) run();
    }

    public void run() {
        Instant now = clock.instant();
        for (PredictionDeadline d : f1Data.predictionDeadlinesBetween(now.plus(WINDOW_START), now.plus(WINDOW_END))) {
            try {
                remind(d, now);
            } catch (RuntimeException e) {
                log.warn("Pre-lock reminder failed for race={} session={}", d.raceId(), d.sessionType(), e);
            }
        }
    }

    private void remind(PredictionDeadline d, Instant now) {
        Set<UUID> alreadyPredicted = predictions.usersWithPrediction(d.raceId(), d.sessionType());
        List<DeviceToken> recipients = notificationService.predictionReminderRecipients(alreadyPredicted);
        if (!reminderLog.claim(d.raceId(), d.sessionType(), now)) return;
        notificationService.sendPredictionReminder(recipients, d.raceId(), d.raceName(), d.sessionType());
    }
}
