package dev.huelin.pitwallguru.f1data.publisher;

import dev.huelin.pitwallguru.common.events.*;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;

/**
 * Publishes the F1 data events (session complete, final result, amended result)
 * to the prediction, scoring, notification and analytics domains.
 *
 * Was a RabbitMQ publish to the f1.events exchange while f1-data-service ran as
 * its own process. Every consumer now lives in this app, so it is a Spring
 * ApplicationEvent. Consumers of these three events listen with @Async (see
 * AsyncEventsConfig): each runs on its own thread, so a consumer that throws
 * neither stops the poller that published the event nor the other consumers,
 * which is the isolation the per-domain queues used to give.
 */
@Component
public class F1EventPublisher {
    private final ApplicationEventPublisher events;

    public F1EventPublisher(ApplicationEventPublisher events) {
        this.events = events;
    }

    public void publishSessionComplete(SessionCompleteEvent event) {
        events.publishEvent(event);
    }

    public void publishRaceResultFinal(RaceResultFinalEvent event) {
        events.publishEvent(event);
    }

    public void publishResultAmended(ResultAmendedEvent event) {
        events.publishEvent(event);
    }
}
