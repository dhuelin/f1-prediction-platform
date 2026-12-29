package dev.huelin.pitwallguru.notification.service;

import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.notification.model.DeviceToken;
import dev.huelin.pitwallguru.notification.repository.PredictionReminderLog;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * The race start push (#376), within a minute of the Grand Prix's start time. Like the
 * pre-lock reminder, a race is claimed before its push goes out, so it is sent at most
 * once. A server that was down at the start sends it up to 10 minutes late, then not at all.
 */
@Component
public class RaceStartJob {

    static final Duration LATE_BY_AT_MOST = Duration.ofMinutes(10);
    /** Key in prediction_reminders, next to the RACE and SPRINT reminders. */
    static final String CLAIM = "RACE_START";

    private static final Logger log = LoggerFactory.getLogger(RaceStartJob.class);

    private final F1DataClient f1Data;
    private final PredictionReminderLog sent;
    private final NotificationService notificationService;
    private final Clock clock;
    private final boolean scheduled;

    public RaceStartJob(F1DataClient f1Data, PredictionReminderLog sent,
                        NotificationService notificationService, Clock clock,
                        @Value("${pitwall.reminders.scheduled:true}") boolean scheduled) {
        this.f1Data = f1Data;
        this.sent = sent;
        this.notificationService = notificationService;
        this.clock = clock;
        this.scheduled = scheduled;
    }

    @Scheduled(fixedDelay = 60_000, initialDelay = 60_000)
    void scheduledRun() {
        if (scheduled) run();
    }

    public void run() {
        Instant now = clock.instant();
        for (F1DataClient.SessionRef race : f1Data.racesStartingBetween(now.minus(LATE_BY_AT_MOST), now)) {
            try {
                List<DeviceToken> recipients = notificationService.raceStartRecipients();
                if (!sent.claim(race.raceId(), CLAIM, now)) continue;
                notificationService.sendRaceStartAlert(recipients, race.raceId(), race.raceName());
            } catch (RuntimeException e) {
                log.warn("Race start push failed for {}", race.raceId(), e);
            }
        }
    }
}
