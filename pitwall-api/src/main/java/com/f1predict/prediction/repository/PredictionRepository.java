package com.f1predict.prediction.repository;

import com.f1predict.prediction.model.Prediction;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PredictionRepository extends JpaRepository<Prediction, UUID> {
    Optional<Prediction> findByUserIdAndRaceIdAndSessionType(UUID userId, String raceId, String sessionType);
    List<Prediction> findByRaceIdAndSessionType(String raceId, String sessionType);
    List<Prediction> findByRaceId(String raceId);
    List<Prediction> findByUserId(UUID userId);
    List<Prediction> findByRaceIdAndSessionTypeAndLockedTrue(String raceId, String sessionType);
    boolean existsByRaceIdAndSessionTypeAndLockedTrue(String raceId, String sessionType);

    @Query("select distinct p.userId from Prediction p where p.raceId = :raceId and p.sessionType = :sessionType")
    List<UUID> findUserIdsByRaceIdAndSessionType(@Param("raceId") String raceId,
                                                 @Param("sessionType") String sessionType);
}
