package dev.huelin.pitwallguru.notification.service;

import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.integration.f1data.PredictionDeadline;
import dev.huelin.pitwallguru.notification.repository.PredictionReminderLog;
import dev.huelin.pitwallguru.prediction.api.PredictionDirectory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** The one extra reminder in the opener's week (#394). */
class OpenerReminderTest {

    private static final Instant SPRINT_LOCK = Instant.parse("2027-03-12T15:30:00Z");
    private static final Instant RACE_LOCK = Instant.parse("2027-03-13T16:00:00Z");

    private final F1DataClient f1Data = mock(F1DataClient.class);
    private final PredictionDirectory predictions = mock(PredictionDirectory.class);
    private final PredictionReminderLog log = mock(PredictionReminderLog.class);
    private final NotificationService notifications = mock(NotificationService.class);

    @BeforeEach
    void claimsWork() {
        when(log.claim(any(), any(), any())).thenReturn(true);
    }

    private void runAt(String now, String raceId) {
        when(f1Data.predictionDeadlinesBetween(any(), any())).thenAnswer(call -> Stream.of(
                new PredictionDeadline(raceId, "Bahrain Grand Prix", "RACE", RACE_LOCK),
                new PredictionDeadline(raceId, "Bahrain Grand Prix", "SPRINT", SPRINT_LOCK))
            .filter(d -> !d.deadline().isBefore(call.getArgument(0)) && !d.deadline().isAfter(call.getArgument(1)))
            .toList());
        new PredictionReminderJob(f1Data, predictions, log, notifications,
            Clock.fixed(Instant.parse(now), ZoneOffset.UTC), true).run();
    }

    @Test
    void goesOutThreeDaysBeforeTheFirstLockToPlayersWithoutAPrediction() {
        Set<UUID> done = Set.of(UUID.randomUUID());
        when(predictions.usersWithPrediction("2027-01", "SPRINT")).thenReturn(done);

        runAt("2027-03-09T15:32:00Z", "2027-01");

        verify(notifications).predictionReminderRecipients(done);
        verify(log).claim(eq("2027-01"), eq("OPENER"), any());
        verify(notifications).sendOpenerReminder(List.of(), "2027-01", "Bahrain Grand Prix", "SPRINT");
    }

    @Test
    void goesOutOnce() {
        when(log.claim(any(), eq("OPENER"), any())).thenReturn(false);
        runAt("2027-03-09T15:37:00Z", "2027-01");
        verify(notifications, never()).sendOpenerReminder(any(), any(), any(), any());
    }

    @Test
    void notEarlier() {
        runAt("2027-03-09T15:25:00Z", "2027-01");
        verify(notifications, never()).sendOpenerReminder(any(), any(), any(), any());
    }

    @Test
    void notForOtherRounds() {
        runAt("2027-03-09T15:32:00Z", "2027-02");
        verify(notifications, never()).sendOpenerReminder(any(), any(), any(), any());
    }
}
