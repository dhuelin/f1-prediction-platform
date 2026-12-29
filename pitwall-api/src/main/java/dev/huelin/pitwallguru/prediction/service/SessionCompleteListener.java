package dev.huelin.pitwallguru.prediction.service;

import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import dev.huelin.pitwallguru.common.events.SessionCompleteEvent.SessionType;
import dev.huelin.pitwallguru.prediction.model.Prediction;
import dev.huelin.pitwallguru.prediction.publisher.PredictionEventPublisher;
import dev.huelin.pitwallguru.prediction.repository.PredictionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class SessionCompleteListener {

    private static final Logger log = LoggerFactory.getLogger(SessionCompleteListener.class);

    private final PredictionRepository predictionRepository;
    private final PredictionEventPublisher eventPublisher;

    public SessionCompleteListener(PredictionRepository predictionRepository,
                                    PredictionEventPublisher eventPublisher) {
        this.predictionRepository = predictionRepository;
        this.eventPublisher = eventPublisher;
    }

    @Async
    @EventListener
    public void onSessionComplete(SessionCompleteEvent event) {
        // Lock main race predictions on QUALIFYING; sprint predictions on SPRINT_SHOOTOUT
        String sessionType;
        if (event.sessionType() == SessionType.QUALIFYING) {
            sessionType = "RACE";
        } else if (event.sessionType() == SessionType.SPRINT_SHOOTOUT) {
            sessionType = "SPRINT";
        } else {
            return; // SPRINT and RACE events don't trigger a lock
        }
        int lockedCount = lockPredictions(event.raceId(), sessionType);
        log.info("Locked {} {} predictions for race {}", lockedCount, sessionType, event.raceId());
        try {
            eventPublisher.publishPredictionLocked(event.raceId(), event.sessionType(), lockedCount);
        } catch (Exception e) {
            log.warn("Failed to publish PREDICTION_LOCKED event for race {} — locks are committed", event.raceId(), e);
        }
    }

    @Transactional
    public int lockPredictions(String raceId, String sessionType) {
        List<Prediction> predictions = predictionRepository.findByRaceIdAndSessionType(raceId, sessionType);
        predictions.forEach(p -> p.setLocked(true));
        predictionRepository.saveAll(predictions);
        return predictions.size();
    }
}
