package dev.huelin.pitwallguru.notification.service;

import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.integration.f1data.PredictionDeadline;
import dev.huelin.pitwallguru.notification.model.DeviceToken;
import dev.huelin.pitwallguru.notification.repository.PredictionReminderLog;
import dev.huelin.pitwallguru.prediction.api.PredictionDirectory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Reminds players who have not predicted yet, about 2 hours before predictions
 * for a session lock (#208). Runs every 5 minutes; a session is picked up while
 * its deadline is 1h45 to 2h15 away and is reminded at most once: recipients
 * are worked out first, then the session is claimed, then the push goes out.
 *
 * The season's opener gets one more, three days ahead (#394): after the winter
 * nobody has the first lock in mind, and it can be on a Friday.
 */
@Component
public class PredictionReminderJob {

    static final Duration WINDOW_START = Duration.ofMinutes(105);
    static final Duration WINDOW_END = Duration.ofMinutes(135);

    static final Duration OPENER_START = Duration.ofHours(60);
    static final Duration OPENER_END = Duration.ofHours(72);
    /** Key in prediction_reminders, next to the RACE and SPRINT reminders. */
    static final String OPENER = "OPENER";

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
        try {
            remindOfOpener(now);
        } catch (RuntimeException e) {
            log.warn("Opener reminder failed", e);
        }
    }

    /** The window is half a day long, so a server that was down for a while still sends it. */
    private void remindOfOpener(Instant now) {
        Optional<PredictionDeadline> opener = f1Data
            .predictionDeadlinesBetween(now.plus(OPENER_START), now.plus(OPENER_END)).stream()
            // Race ids are season and round: "2027-01".
            .filter(d -> d.raceId().endsWith("-01"))
            .min(Comparator.comparing(PredictionDeadline::deadline));
        if (opener.isEmpty()) return;
        PredictionDeadline d = opener.get();
        Set<UUID> alreadyPredicted = predictions.usersWithPrediction(d.raceId(), d.sessionType());
        List<DeviceToken> recipients = notificationService.predictionReminderRecipients(alreadyPredicted);
        if (!reminderLog.claim(d.raceId(), OPENER, now)) return;
        notificationService.sendOpenerReminder(recipients, d.raceId(), d.raceName(), d.sessionType());
    }

    private void remind(PredictionDeadline d, Instant now) {
        Set<UUID> alreadyPredicted = predictions.usersWithPrediction(d.raceId(), d.sessionType());
        List<DeviceToken> recipients = notificationService.predictionReminderRecipients(alreadyPredicted);
        if (!reminderLog.claim(d.raceId(), d.sessionType(), now)) return;
        notificationService.sendPredictionReminder(recipients, d.raceId(), d.raceName(), d.sessionType());
    }
}
