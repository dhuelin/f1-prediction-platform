package dev.huelin.pitwallguru.f1data.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "sessions")
public class Session {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "race_id", nullable = false)
    private Race race;

    @Column(nullable = false, length = 20)
    @Enumerated(EnumType.STRING)
    private SessionType sessionType;

    @Column(nullable = false)
    private Instant scheduledAt;

    @Column(nullable = false)
    private boolean completed = false;

    private Instant completedAt;

    /**
     * The owner's ruling (#192); the feed has no partial-distance or cancelled flag.
     * Only SessionRepository.updateRuling changes it (not updatable here), so a
     * concurrent save of a stale entity cannot undo a ruling.
     */
    @Column(nullable = false, length = 20, updatable = false)
    @Enumerated(EnumType.STRING)
    private Ruling ruling = Ruling.NORMAL;

    /** Safety cars deployed in a race or sprint, from OpenF1; null = not known (#250). */
    private Integer safetyCars;

    /**
     * Counts the changes that need (re-)scoring: results stored, amended or ruled on (#375).
     * Changed only by SessionRepository.resultsChanged, never by saving the entity.
     */
    @Column(nullable = false, insertable = false, updatable = false)
    private int resultsVersion;

    /** The results version that was last scored completely; set by SessionRepository.markScored. */
    @Column(nullable = false, insertable = false, updatable = false)
    private int scoredVersion;

    public int getResultsVersion() {
        return resultsVersion;
    }

    public int getScoredVersion() {
        return scoredVersion;
    }

    public Integer getSafetyCars() {
        return safetyCars;
    }

    public void setSafetyCars(Integer safetyCars) {
        this.safetyCars = safetyCars;
    }

    /** For events: the stored count, or RaceResultFinalEvent.SAFETY_CARS_UNKNOWN. */
    public int safetyCarsOrUnknown() {
        return safetyCars != null ? safetyCars : dev.huelin.pitwallguru.common.events.RaceResultFinalEvent.SAFETY_CARS_UNKNOWN;
    }

    public enum SessionType { QUALIFYING, RACE, SPRINT, SPRINT_SHOOTOUT }

    public enum Ruling { NORMAL, HALF_POINTS, CANCELLED }

    public Ruling getRuling() {
        return ruling;
    }

    public void setRuling(Ruling ruling) {
        this.ruling = ruling;
    }

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    public Race getRace() {
        return race;
    }

    public void setRace(Race race) {
        this.race = race;
    }

    public SessionType getSessionType() {
        return sessionType;
    }

    public void setSessionType(SessionType sessionType) {
        this.sessionType = sessionType;
    }

    public Instant getScheduledAt() {
        return scheduledAt;
    }

    public void setScheduledAt(Instant scheduledAt) {
        this.scheduledAt = scheduledAt;
    }

    public boolean isCompleted() {
        return completed;
    }

    public void setCompleted(boolean completed) {
        this.completed = completed;
    }

    public Instant getCompletedAt() {
        return completedAt;
    }

    public void setCompletedAt(Instant completedAt) {
        this.completedAt = completedAt;
    }
}
