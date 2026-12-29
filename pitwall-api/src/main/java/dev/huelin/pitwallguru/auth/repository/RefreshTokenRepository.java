package dev.huelin.pitwallguru.auth.repository;

import dev.huelin.pitwallguru.auth.model.RefreshToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID> {
    Optional<RefreshToken> findByTokenHash(String tokenHash);

    /** Tokens that can't be used any more. */
    @Transactional
    @Modifying
    @Query("DELETE FROM RefreshToken t WHERE t.user.id = :userId AND (t.expiresAt < :now "
        + "OR (t.revoked = true AND (t.replacedAt IS NULL OR t.replacedAt < :replacedBefore)))")
    void deleteUnusable(@Param("userId") UUID userId, @Param("now") Instant now,
                        @Param("replacedBefore") Instant replacedBefore);

    /** Ends the grace period of the user's replaced tokens. */
    @Transactional
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE RefreshToken t SET t.replacedAt = NULL WHERE t.user.id = :userId")
    void endGrace(@Param("userId") UUID userId);

    @Transactional
    void deleteAllByUserId(UUID userId);
}
