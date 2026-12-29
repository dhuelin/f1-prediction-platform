package dev.huelin.pitwallguru.analytics.listener;

import dev.huelin.pitwallguru.analytics.model.RaceAnalyticsEvent;
import dev.huelin.pitwallguru.analytics.repository.RaceAnalyticsEventRepository;
import dev.huelin.pitwallguru.analytics.service.AnalyticsIngestionService;
import dev.huelin.pitwallguru.common.events.*;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

@Component
public class AnalyticsEventListener {

    private static final Logger log = LoggerFactory.getLogger(AnalyticsEventListener.class);

    private final RaceAnalyticsEventRepository repository;
    private final AnalyticsIngestionService ingestionService;
    private final ObjectMapper objectMapper;

    public AnalyticsEventListener(RaceAnalyticsEventRepository repository,
                                   AnalyticsIngestionService ingestionService,
                                   ObjectMapper objectMapper) {
        this.repository = repository;
        this.ingestionService = ingestionService;
        this.objectMapper = objectMapper;
    }

    // In-process events — prediction and scoring share this process now
    @EventListener
    public void onPredictionLocked(PredictionLockedEvent event) {
        log.info("analytics: PredictionLocked race={} lockedCount={}", event.raceId(), event.lockedCount());
        persist("PREDICTION_LOCKED", event.raceId(), null, toJson(event));
        ingestionService.recordPredictionLocked(event);
    }

    @Async
    @EventListener
    public void onRaceResultFinal(RaceResultFinalEvent event) {
        log.info("analytics: RaceResultFinal race={} session={}", event.raceId(), event.sessionType());
        persist("RACE_RESULT_FINAL", event.raceId(), null, toJson(event));
    }

    @EventListener
    public void onStandingsUpdated(StandingsUpdatedEvent event) {
        log.info("analytics: StandingsUpdated race={} league={} members={}", event.raceId(), event.leagueId(), event.memberCount());
        persist("STANDINGS_UPDATED", event.raceId(), event.leagueId(), toJson(event));
    }

    @Async
    @EventListener
    public void onSessionComplete(SessionCompleteEvent event) {
        log.info("analytics: SessionComplete race={} session={}", event.raceId(), event.sessionType());
        persist("SESSION_COMPLETE", event.raceId(), null, toJson(event));
    }

    private void persist(String eventType, String raceId, String leagueId, String payload) {
        try {
            repository.save(new RaceAnalyticsEvent(eventType, raceId, leagueId, payload));
        } catch (Exception e) {
            log.error("analytics: failed to persist event type={} race={}", eventType, raceId, e);
            throw e;
        }
    }

    private String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (JacksonException e) {
            log.warn("analytics: could not serialize event {}", obj.getClass().getSimpleName(), e);
            return "{}";
        }
    }
}
