package dev.huelin.pitwallguru.scoring.repository;

import dev.huelin.pitwallguru.scoring.model.SeasonScore;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface SeasonScoreRepository extends JpaRepository<SeasonScore, UUID> {
    List<SeasonScore> findByLeagueIdAndSeason(UUID leagueId, int season);
    List<SeasonScore> findByLeagueId(UUID leagueId);
    List<SeasonScore> findByUserId(UUID userId);
    List<SeasonScore> findByUserIdAndLeagueId(UUID userId, UUID leagueId);

    @Query("SELECT DISTINCT s.leagueId FROM SeasonScore s WHERE s.season = :season")
    List<UUID> findDistinctLeagueIdsBySeason(int season);

    @Query("SELECT COALESCE(SUM(s.totalPoints), 0) FROM SeasonScore s WHERE s.userId = :userId AND s.leagueId = :leagueId")
    int sumPointsByUserIdAndLeagueId(UUID userId, UUID leagueId);
}
