package dev.huelin.pitwallguru.prediction.repository;

import dev.huelin.pitwallguru.prediction.model.SeasonPrediction;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SeasonPredictionRepository extends JpaRepository<SeasonPrediction, UUID> {
    Optional<SeasonPrediction> findByUserIdAndSeason(UUID userId, int season);
    List<SeasonPrediction> findBySeason(int season);
    List<SeasonPrediction> findByUserId(UUID userId);
}
