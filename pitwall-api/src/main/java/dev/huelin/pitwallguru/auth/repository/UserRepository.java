package dev.huelin.pitwallguru.auth.repository;

import dev.huelin.pitwallguru.auth.model.Emails;
import dev.huelin.pitwallguru.auth.model.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface UserRepository extends JpaRepository<User, UUID> {
    /** Case-insensitive: the address is normalised the way User.setEmail stores it. */
    default Optional<User> findByEmail(String email) {
        return findUserByEmail(Emails.normalise(email));
    }

    /** Case-insensitive, like {@link #findByEmail}. */
    default boolean existsByEmail(String email) {
        return existsUserByEmail(Emails.normalise(email));
    }

    /** Exact match on the stored (normalised) address; use findByEmail. */
    Optional<User> findUserByEmail(String email);

    /** Exact match on the stored (normalised) address; use existsByEmail. */
    boolean existsUserByEmail(String email);

    Optional<User> findByUsername(String username);
    boolean existsByUsername(String username);

    @org.springframework.data.jpa.repository.Query("select u.id from User u")
    List<UUID> findAllIds();

    List<User> findByCreatedAtGreaterThanEqual(Instant since);
}
