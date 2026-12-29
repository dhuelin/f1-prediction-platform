package dev.huelin.pitwallguru.prediction.repository;

import dev.huelin.pitwallguru.prediction.model.BonusBet;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

public interface BonusBetRepository extends JpaRepository<BonusBet, UUID> {
    List<BonusBet> findByPredictionIdOrderByCreatedAtAscIdAsc(UUID predictionId);
}
