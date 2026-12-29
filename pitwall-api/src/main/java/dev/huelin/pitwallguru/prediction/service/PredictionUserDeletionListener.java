package dev.huelin.pitwallguru.prediction.service;

import dev.huelin.pitwallguru.auth.api.UserDeletedEvent;
import dev.huelin.pitwallguru.prediction.repository.PredictionRepository;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** Erases a deleted user's predictions; entries and bonus bets cascade. */
@Component
public class PredictionUserDeletionListener {

    private final PredictionRepository predictionRepository;

    public PredictionUserDeletionListener(PredictionRepository predictionRepository) {
        this.predictionRepository = predictionRepository;
    }

    @EventListener
    public void onUserDeleted(UserDeletedEvent event) {
        predictionRepository.deleteAll(predictionRepository.findByUserId(event.userId()));
    }
}
