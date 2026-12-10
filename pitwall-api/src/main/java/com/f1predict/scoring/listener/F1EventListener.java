package com.f1predict.scoring.listener;

import com.f1predict.common.events.RaceResultFinalEvent;
import com.f1predict.common.events.ResultAmendedEvent;
import com.f1predict.scoring.service.ScoringOrchestrator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

@Component
public class F1EventListener {

    private static final Logger log = LoggerFactory.getLogger(F1EventListener.class);

    private final ScoringOrchestrator orchestrator;

    public F1EventListener(ScoringOrchestrator orchestrator) {
        this.orchestrator = orchestrator;
    }

    @Async
    @EventListener
    public void onRaceResultFinal(RaceResultFinalEvent event) {
        log.info("Received RACE_RESULT_FINAL: race={} session={} partialDistance={} fastestLap={} sc={}",
            event.raceId(), event.sessionType(), event.isPartialDistance(),
            event.fastestLapDriver(), event.safetyCarsDeployed());
        try {
            orchestrator.scoreRace(
                event.raceId(),
                event.sessionType(),
                event.results(),
                event.fastestLapDriver(),
                event.safetyCarsDeployed(),
                event.isPartialDistance(),
                false,
                1);
        } catch (Exception e) {
            log.error("Failed to score race {} — not retried, see AsyncEventsConfig", event.raceId(), e);
            throw e;
        }
    }

    @Async
    @EventListener
    public void onResultAmended(ResultAmendedEvent event) {
        log.info("Received RESULT_AMENDED: race={} session={} reason={}",
            event.raceId(), event.sessionType(), event.amendmentReason());
        try {
            orchestrator.scoreRace(
                event.raceId(),
                event.sessionType(),
                event.amendedResults(),
                event.fastestLapDriver(),
                event.safetyCarsDeployed(),
                false,
                false,
                1);
        } catch (Exception e) {
            log.error("Failed to re-score race {} after amendment — not retried, see AsyncEventsConfig", event.raceId(), e);
            throw e;
        }
    }
}
