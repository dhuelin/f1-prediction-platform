package dev.huelin.pitwallguru.league.repository;

import dev.huelin.pitwallguru.league.model.LeagueMember;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

public interface LeagueMemberRepository extends JpaRepository<LeagueMember, UUID> {
    Optional<LeagueMember> findByLeagueIdAndUserId(UUID leagueId, UUID userId);
    List<LeagueMember> findByLeagueId(UUID leagueId);
    List<LeagueMember> findByUserId(UUID userId);
    List<LeagueMember> findByUserIdIn(Collection<UUID> userIds);
    @Query("select distinct m.userId from LeagueMember m, League l "
        + "where l.id = m.leagueId and l.global = false and m.userId in :userIds")
    Set<UUID> findUserIdsInOwnLeague(@Param("userIds") Collection<UUID> userIds);
    long countByLeagueId(UUID leagueId);
}
