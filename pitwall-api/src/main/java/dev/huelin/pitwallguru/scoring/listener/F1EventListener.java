package dev.huelin.pitwallguru.scoring.listener;

import dev.huelin.pitwallguru.common.events.RaceResultFinalEvent;
import dev.huelin.pitwallguru.common.events.ResultAmendedEvent;
import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import dev.huelin.pitwallguru.common.events.SessionScoredEvent;
import dev.huelin.pitwallguru.scoring.service.SessionScoringService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

/**
 * Scores a session as soon as its results are in or change, then says so: the
 * pushes about results go out after the points exist (#376). When scoring fails here,
 * SessionScoringService.catchUp tries again.
 */
@Component
public class F1EventListener {

    private static final Logger log = LoggerFactory.getLogger(F1EventListener.class);

    private final SessionScoringService scoring;
    private final ApplicationEventPublisher events;

    public F1EventListener(SessionScoringService scoring, ApplicationEventPublisher events) {
        this.scoring = scoring;
        this.events = events;
    }

    @Async
    @EventListener
    public void onRaceResultFinal(RaceResultFinalEvent event) {
        log.info("Received RACE_RESULT_FINAL: race={} session={}", event.raceId(), event.sessionType());
        scoreAndAnnounce(event.raceId(), event.sessionType(), null);
    }

    @Async
    @EventListener
    public void onResultAmended(ResultAmendedEvent event) {
        log.info("Received RESULT_AMENDED: race={} session={} reason={}",
            event.raceId(), event.sessionType(), event.amendmentReason());
        scoreAndAnnounce(event.raceId(), event.sessionType(), event.amendmentReason());
    }

    private void scoreAndAnnounce(String raceId, SessionCompleteEvent.SessionType type, String amendmentReason) {
        if (!scoring.score(raceId, type)) return;
        events.publishEvent(new SessionScoredEvent(raceId, type, amendmentReason));
    }
}
