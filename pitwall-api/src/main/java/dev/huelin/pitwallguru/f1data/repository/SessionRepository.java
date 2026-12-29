package dev.huelin.pitwallguru.f1data.repository;

import dev.huelin.pitwallguru.f1data.model.Session;
import org.springframework.data.jpa.repository.JpaRepository;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface SessionRepository extends JpaRepository<Session, UUID> {
    List<Session> findByRaceId(String raceId);
    List<Session> findByCompletedFalseAndScheduledAtBetweenOrderByScheduledAtAsc(Instant from, Instant to);
    List<Session> findByRaceIdAndSessionType(String raceId, Session.SessionType sessionType);
    boolean existsByScheduledAtBetweenAndCompletedFalse(Instant from, Instant to);
    boolean existsBySessionTypeAndScheduledAtBetweenAndCompletedFalse(
        Session.SessionType type, Instant from, Instant to);

    @org.springframework.data.jpa.repository.Query(
        "SELECT s.race.id FROM Session s WHERE s.sessionType = :type " +
        "AND s.scheduledAt BETWEEN :from AND :to AND s.completed = false")
    java.util.Optional<String> findActiveRaceIdByType(
        @org.springframework.data.repository.query.Param("type") Session.SessionType type,
        @org.springframework.data.repository.query.Param("from") Instant from,
        @org.springframework.data.repository.query.Param("to") Instant to);

    /**
     * Sets the owner's ruling (#192) in one statement. The ruling column is not
     * updatable through the entity, so ingestion saving a session it loaded
     * earlier can never put an older ruling back.
     */
    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true, clearAutomatically = true)
    @org.springframework.data.jpa.repository.Query("UPDATE Session s SET s.ruling = :ruling WHERE s.id = :id")
    int updateRuling(@org.springframework.data.repository.query.Param("id") UUID id,
                     @org.springframework.data.repository.query.Param("ruling") Session.Ruling ruling);

    /** The session's results are new or different: it needs scoring (#375). */
    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query(
        "UPDATE Session s SET s.resultsVersion = s.resultsVersion + 1 WHERE s.id = :id")
    int resultsChanged(@org.springframework.data.repository.query.Param("id") UUID id);

    /** Everything up to this results version is scored. A change made meanwhile stays unscored. */
    @org.springframework.transaction.annotation.Transactional
    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true)
    @org.springframework.data.jpa.repository.Query(
        "UPDATE Session s SET s.scoredVersion = :version WHERE s.id = :id AND s.scoredVersion < :version")
    int markScored(@org.springframework.data.repository.query.Param("id") UUID id,
                   @org.springframework.data.repository.query.Param("version") int version);

    /** Races and sprints that are over but not (completely) scored, oldest first. */
    @org.springframework.data.jpa.repository.Query(
        "SELECT s FROM Session s JOIN FETCH s.race WHERE s.completed = true " +
        "AND s.scoredVersion < s.resultsVersion " +
        "AND s.sessionType IN (dev.huelin.pitwallguru.f1data.model.Session.SessionType.RACE, " +
        "dev.huelin.pitwallguru.f1data.model.Session.SessionType.SPRINT) ORDER BY s.scheduledAt")
    List<Session> findUnscored();

    /** Races and sprints that started in this period and still have no complete scores. */
    @org.springframework.data.jpa.repository.Query(
        "SELECT s FROM Session s JOIN FETCH s.race WHERE s.scheduledAt BETWEEN :from AND :to " +
        "AND (s.completed = false OR s.scoredVersion < s.resultsVersion) " +
        "AND s.sessionType IN (dev.huelin.pitwallguru.f1data.model.Session.SessionType.RACE, " +
        "dev.huelin.pitwallguru.f1data.model.Session.SessionType.SPRINT) ORDER BY s.scheduledAt")
    List<Session> findWithoutScores(@org.springframework.data.repository.query.Param("from") Instant from,
                                    @org.springframework.data.repository.query.Param("to") Instant to);

    @org.springframework.data.jpa.repository.Query(
        "SELECT s FROM Session s JOIN FETCH s.race WHERE s.sessionType = :type " +
        "AND s.scheduledAt BETWEEN :from AND :to")
    List<Session> findStarting(@org.springframework.data.repository.query.Param("type") Session.SessionType type,
                               @org.springframework.data.repository.query.Param("from") Instant from,
                               @org.springframework.data.repository.query.Param("to") Instant to);
}
