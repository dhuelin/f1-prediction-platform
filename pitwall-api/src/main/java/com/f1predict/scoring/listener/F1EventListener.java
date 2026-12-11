package com.f1predict.scoring.listener;

import com.f1predict.common.events.RaceResultFinalEvent;
import com.f1predict.common.events.ResultAmendedEvent;
import com.f1predict.scoring.service.ScoringOrchestrator;
import com.f1predict.scoring.service.SeasonScoringService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

@Component
public class F1EventListener {

    private static final Logger log = LoggerFactory.getLogger(F1EventListener.class);

    private final ScoringOrchestrator orchestrator;
    private final SeasonScoringService seasonScoring;

    public F1EventListener(ScoringOrchestrator orchestrator, SeasonScoringService seasonScoring) {
        this.orchestrator = orchestrator;
        this.seasonScoring = seasonScoring;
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
                roundOf(event.raceId()));
        } catch (Exception e) {
            log.error("Failed to score race {} — not retried, see AsyncEventsConfig", event.raceId(), e);
            throw e;
        }
        scoreSeason(event.raceId());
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
                roundOf(event.raceId()));
        } catch (Exception e) {
            log.error("Failed to re-score race {} after amendment — not retried, see AsyncEventsConfig", event.raceId(), e);
            throw e;
        }
        scoreSeason(event.raceId());
    }

    /**
     * Season picks (#216) are scored once the season's last race has a result, and
     * again after any later change to that season's results. A failure here never
     * undoes the race scoring above.
     */
    private void scoreSeason(String raceId) {
        Integer season = seasonOf(raceId);
        if (season == null) return;
        try {
            seasonScoring.scoreSeasonIfOver(season);
        } catch (Exception e) {
            log.error("Failed to score season picks for {} after {}", season, raceId, e);
        }
    }

    /** "2026-05" -> 2026; null when the id has no season prefix. */
    static Integer seasonOf(String raceId) {
        int dash = raceId == null ? -1 : raceId.indexOf('-');
        if (dash <= 0) return null;
        try {
            return Integer.parseInt(raceId.substring(0, dash));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * League scoring configs take effect from a race number; race ids are
     * "<season>-<round>" (e.g. "2026-05"), so the round is the race number.
     */
    static int roundOf(String raceId) {
        int dash = raceId == null ? -1 : raceId.lastIndexOf('-');
        if (dash < 0) return 1;
        try {
            return Integer.parseInt(raceId.substring(dash + 1));
        } catch (NumberFormatException e) {
            return 1;
        }
    }
}
