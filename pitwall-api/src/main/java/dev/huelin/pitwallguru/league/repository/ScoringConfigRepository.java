package dev.huelin.pitwallguru.league.repository;

import dev.huelin.pitwallguru.league.model.ScoringConfig;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Rule versions of a league, ordered by the (season, round) they start at (#298). */
public interface ScoringConfigRepository extends JpaRepository<ScoringConfig, UUID> {
    List<ScoringConfig> findByLeagueIdOrderByEffectiveFromSeasonDescEffectiveFromRaceDesc(UUID leagueId);

    List<ScoringConfig> findByEffectiveFromSeasonOrderByEffectiveFromRaceAsc(int season);

    /** The latest version: the rules that apply from now on. */
    Optional<ScoringConfig> findTopByLeagueIdOrderByEffectiveFromSeasonDescEffectiveFromRaceDesc(UUID leagueId);

    Optional<ScoringConfig> findByLeagueIdAndEffectiveFromSeasonAndEffectiveFromRace(
        UUID leagueId, int effectiveFromSeason, int effectiveFromRace);

    /** Versions in force at or before a season's round, newest first. */
    @Query("""
        SELECT c FROM ScoringConfig c
        WHERE c.leagueId = :leagueId
          AND (c.effectiveFromSeason < :season
               OR (c.effectiveFromSeason = :season AND c.effectiveFromRace <= :round))
        ORDER BY c.effectiveFromSeason DESC, c.effectiveFromRace DESC
        """)
    List<ScoringConfig> findInForceAt(@Param("leagueId") UUID leagueId,
                                      @Param("season") int season,
                                      @Param("round") int round);

    /** Earliest version: fallback when every version starts after the race in question. */
    Optional<ScoringConfig> findTopByLeagueIdOrderByEffectiveFromSeasonAscEffectiveFromRaceAsc(UUID leagueId);
}
