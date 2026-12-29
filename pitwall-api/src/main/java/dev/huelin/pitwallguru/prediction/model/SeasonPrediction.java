package dev.huelin.pitwallguru.prediction.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** A player's top 3 of the drivers' and constructors' championships for a season (#216). */
@Entity
@Table(name = "season_predictions")
public class SeasonPrediction {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false)
    private UUID userId;

    @Column(nullable = false)
    private int season;

    @Column(name = "driver_1", nullable = false, length = 10) private String driver1;
    @Column(name = "driver_2", nullable = false, length = 10) private String driver2;
    @Column(name = "driver_3", nullable = false, length = 10) private String driver3;
    @Column(name = "constructor_1", nullable = false, length = 100) private String constructor1;
    @Column(name = "constructor_2", nullable = false, length = 100) private String constructor2;
    @Column(name = "constructor_3", nullable = false, length = 100) private String constructor3;

    @Column(nullable = false)
    private Instant updatedAt;

    public UUID getId() { return id; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public int getSeason() { return season; }
    public void setSeason(int season) { this.season = season; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }

    public List<String> getDrivers() { return List.of(driver1, driver2, driver3); }
    public void setDrivers(List<String> d) { driver1 = d.get(0); driver2 = d.get(1); driver3 = d.get(2); }

    public List<String> getConstructors() { return List.of(constructor1, constructor2, constructor3); }
    public void setConstructors(List<String> c) { constructor1 = c.get(0); constructor2 = c.get(1); constructor3 = c.get(2); }
}
