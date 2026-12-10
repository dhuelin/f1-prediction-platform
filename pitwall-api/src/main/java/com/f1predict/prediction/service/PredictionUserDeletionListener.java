package com.f1predict.prediction.service;

import com.f1predict.auth.api.UserDeletedEvent;
import com.f1predict.prediction.repository.PredictionRepository;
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
