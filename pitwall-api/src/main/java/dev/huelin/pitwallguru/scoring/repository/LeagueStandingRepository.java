package dev.huelin.pitwallguru.scoring.repository;

import dev.huelin.pitwallguru.scoring.dto.MyLeagueTotal;
import dev.huelin.pitwallguru.scoring.model.LeagueStanding;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface LeagueStandingRepository extends JpaRepository<LeagueStanding, UUID> {
    Optional<LeagueStanding> findByUserIdAndLeagueId(UUID userId, UUID leagueId);
    List<LeagueStanding> findByLeagueIdOrderByRankAsc(UUID leagueId);
    List<LeagueStanding> findByUserId(UUID userId);

    /** The user's row in every league, with the size of each table. */
    @Query("""
        SELECT new dev.huelin.pitwallguru.scoring.dto.MyLeagueTotal(s.leagueId, s.totalPoints, s.rank,
            (SELECT COUNT(o) FROM LeagueStanding o WHERE o.leagueId = s.leagueId))
        FROM LeagueStanding s WHERE s.userId = :userId""")
    List<MyLeagueTotal> totalsOf(UUID userId);

    @Query("SELECT COALESCE(AVG(s.totalPoints), 0) FROM LeagueStanding s WHERE s.leagueId = :leagueId")
    int averagePointsByLeagueId(UUID leagueId);

    @Query("SELECT DISTINCT s.leagueId FROM LeagueStanding s")
    List<UUID> findDistinctLeagueIds();
}
