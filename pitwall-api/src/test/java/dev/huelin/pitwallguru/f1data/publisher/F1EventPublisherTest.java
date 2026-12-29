package dev.huelin.pitwallguru.f1data.publisher;

import dev.huelin.pitwallguru.common.events.RaceResultFinalEvent;
import dev.huelin.pitwallguru.common.events.ResultAmendedEvent;
import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;

import java.util.List;

import static org.mockito.Mockito.verify;

@ExtendWith(MockitoExtension.class)
class F1EventPublisherTest {

    @Mock
    private ApplicationEventPublisher events;

    @InjectMocks
    private F1EventPublisher publisher;

    @Test
    void publishSessionComplete_publishesTheEvent() {
        SessionCompleteEvent event = new SessionCompleteEvent(
            "race-2025-01", SessionCompleteEvent.SessionType.QUALIFYING, "2025", 1);

        publisher.publishSessionComplete(event);

        verify(events).publishEvent(event);
    }

    @Test
    void publishRaceResultFinal_publishesTheEvent() {
        RaceResultFinalEvent event = new RaceResultFinalEvent(
            "race-2025-01",
            SessionCompleteEvent.SessionType.RACE,
            List.of(new RaceResultFinalEvent.DriverResult("VER", 1, RaceResultFinalEvent.DriverStatus.CLASSIFIED)),
            false, "VER", 0);

        publisher.publishRaceResultFinal(event);

        verify(events).publishEvent(event);
    }

    @Test
    void publishResultAmended_publishesTheEvent() {
        ResultAmendedEvent event = new ResultAmendedEvent(
            "race-2025-01",
            SessionCompleteEvent.SessionType.RACE,
            List.of(new RaceResultFinalEvent.DriverResult("VER", 2, RaceResultFinalEvent.DriverStatus.CLASSIFIED)),
            "POST_RACE_TIME_PENALTY", null, 0);

        publisher.publishResultAmended(event);

        verify(events).publishEvent(event);
    }
}
