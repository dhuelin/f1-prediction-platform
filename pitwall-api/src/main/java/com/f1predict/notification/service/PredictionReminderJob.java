package com.f1predict.notification.service;

import com.f1predict.integration.f1data.F1DataClient;
import com.f1predict.integration.f1data.PredictionDeadline;
import com.f1predict.notification.repository.PredictionReminderLog;
import com.f1predict.prediction.api.PredictionDirectory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;

/**
 * Reminds players who have not predicted yet, about 2 hours before predictions
 * for a session lock (#208). Runs every 5 minutes; a session is picked up while
 * its deadline is 1h45 to 2h15 away and is reminded once.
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

    public PredictionReminderJob(F1DataClient f1Data, PredictionDirectory predictions,
                                 PredictionReminderLog reminderLog,
                                 NotificationService notificationService, Clock clock) {
        this.f1Data = f1Data;
        this.predictions = predictions;
        this.reminderLog = reminderLog;
        this.notificationService = notificationService;
        this.clock = clock;
    }

    @Scheduled(fixedDelay = 300_000, initialDelay = 60_000)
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
        if (!reminderLog.claim(d.raceId(), d.sessionType(), now)) return;
        Set<UUID> alreadyPredicted = predictions.usersWithPrediction(d.raceId(), d.sessionType());
        notificationService.sendPredictionReminder(d.raceId(), d.raceName(), d.sessionType(), alreadyPredicted);
    }
}
