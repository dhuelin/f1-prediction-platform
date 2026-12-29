package dev.huelin.pitwallguru.scoring.repository;

import dev.huelin.pitwallguru.scoring.model.RaceScore;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RaceScoreRepository extends JpaRepository<RaceScore, UUID> {
    Optional<RaceScore> findByUserIdAndLeagueIdAndRaceIdAndSessionType(UUID userId, UUID leagueId, String raceId, String sessionType);
    List<RaceScore> findByLeagueId(UUID leagueId);
    List<RaceScore> findByLeagueIdAndRaceIdAndSessionType(UUID leagueId, String raceId, String sessionType);
    List<RaceScore> findByUserId(UUID userId);
    List<RaceScore> findByUserIdAndLeagueId(UUID userId, UUID leagueId);
    List<RaceScore> findByUserIdAndRaceId(UUID userId, String raceId);

    @Query("SELECT COALESCE(SUM(r.totalPoints), 0) FROM RaceScore r WHERE r.userId = :userId AND r.leagueId = :leagueId")
    int sumPointsByUserIdAndLeagueId(UUID userId, UUID leagueId);

    interface UserPoints {
        UUID getUserId();
        long getPoints();
    }

    /** Race points of everyone who scored in the league, in one query. */
    @Query("SELECT r.userId AS userId, SUM(r.totalPoints) AS points FROM RaceScore r WHERE r.leagueId = :leagueId GROUP BY r.userId")
    List<UserPoints> sumPointsByLeagueId(UUID leagueId);

    @Query("SELECT COALESCE(AVG(sub.total), 0) FROM (SELECT SUM(r.totalPoints) AS total FROM RaceScore r WHERE r.leagueId = :leagueId GROUP BY r.userId) sub")
    int averagePointsByLeagueId(UUID leagueId);

    @Query("SELECT DISTINCT rs.leagueId FROM RaceScore rs WHERE rs.raceId = :raceId")
    List<UUID> findDistinctLeagueIdsByRaceId(String raceId);

    /**
     * The last weekend these leagues have finished scoring; null without one. Its Grand
     * Prix must be in: on a sprint Saturday the round is only half scored. A cancelled
     * Grand Prix counts when the sprint was scored. Race ids are "2026-07" (season,
     * two-digit round), so the highest is the latest.
     */
    @Query("""
        SELECT MAX(gp.raceId) FROM RaceScore gp
        WHERE gp.leagueId IN :leagueIds AND gp.sessionType = 'RACE'
          AND EXISTS (SELECT 1 FROM RaceScore s
                      WHERE s.leagueId IN :leagueIds AND s.raceId = gp.raceId AND s.cancelled = false)
        """)
    String findLastFinishedRaceId(Collection<UUID> leagueIds);

    List<RaceScore> findByLeagueIdInAndRaceIdAndCancelledFalse(Collection<UUID> leagueIds, String raceId);
}
