package dev.huelin.pitwallguru.prediction.repository;

import dev.huelin.pitwallguru.prediction.model.Prediction;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PredictionRepository extends JpaRepository<Prediction, UUID> {
    Optional<Prediction> findByUserIdAndRaceIdAndSessionType(UUID userId, String raceId, String sessionType);

    /** Same lookup, holding a row lock so two bet saves for one prediction run one after the other. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM Prediction p WHERE p.userId = :userId AND p.raceId = :raceId AND p.sessionType = :sessionType")
    Optional<Prediction> lockByUserIdAndRaceIdAndSessionType(@Param("userId") UUID userId,
                                                            @Param("raceId") String raceId,
                                                            @Param("sessionType") String sessionType);
    List<Prediction> findByRaceIdAndSessionType(String raceId, String sessionType);
    List<Prediction> findByRaceIdAndSessionTypeAndUserIdIn(String raceId, String sessionType, Collection<UUID> userIds);
    List<Prediction> findByRaceId(String raceId);
    List<Prediction> findByUserId(UUID userId);
    List<Prediction> findByUserIdAndRaceIdStartingWith(UUID userId, String raceIdPrefix);
    List<Prediction> findByRaceIdAndSessionTypeAndLockedTrue(String raceId, String sessionType);
    boolean existsByRaceIdAndSessionTypeAndLockedTrue(String raceId, String sessionType);

    /** Rows of user id and number of different races. */
    @Query("select p.userId, count(distinct p.raceId) from Prediction p where p.userId in :userIds group by p.userId")
    List<Object[]> countRacesByUserIdIn(@Param("userIds") Collection<UUID> userIds);

    @Query("select distinct p.userId from Prediction p where p.raceId = :raceId and p.sessionType = :sessionType")
    List<UUID> findUserIdsByRaceIdAndSessionType(@Param("raceId") String raceId,
                                                 @Param("sessionType") String sessionType);
}
