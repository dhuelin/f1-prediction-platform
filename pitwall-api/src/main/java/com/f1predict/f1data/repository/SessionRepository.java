package com.f1predict.f1data.repository;

import com.f1predict.f1data.model.Session;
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
}
