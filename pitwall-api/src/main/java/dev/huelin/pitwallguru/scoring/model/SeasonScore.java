package dev.huelin.pitwallguru.scoring.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

/** Points a member's season picks (#216) earned in a league, added after the last race. */
@Entity
@Table(name = "season_scores")
public class SeasonScore {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false) private UUID userId;
    @Column(nullable = false) private UUID leagueId;
    @Column(nullable = false) private int season;
    @Column(nullable = false) private int driverPoints;
    @Column(nullable = false) private int constructorPoints;
    @Column(nullable = false) private int totalPoints;
    @Column(nullable = false) private Instant scoredAt;

    public UUID getId() { return id; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public UUID getLeagueId() { return leagueId; }
    public void setLeagueId(UUID leagueId) { this.leagueId = leagueId; }
    public int getSeason() { return season; }
    public void setSeason(int season) { this.season = season; }
    public int getDriverPoints() { return driverPoints; }
    public void setDriverPoints(int driverPoints) { this.driverPoints = driverPoints; }
    public int getConstructorPoints() { return constructorPoints; }
    public void setConstructorPoints(int constructorPoints) { this.constructorPoints = constructorPoints; }
    public int getTotalPoints() { return totalPoints; }
    public void setTotalPoints(int totalPoints) { this.totalPoints = totalPoints; }
    public Instant getScoredAt() { return scoredAt; }
    public void setScoredAt(Instant scoredAt) { this.scoredAt = scoredAt; }
}
