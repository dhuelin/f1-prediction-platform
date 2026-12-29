package dev.huelin.pitwallguru.sim;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

/** The one row of sim_state: where a season simulation's clock stands. */
@Entity
@Table(name = "sim_state")
public class SimState {

    static final short ID = 1;

    @Id
    private short id = ID;

    @Column(nullable = false)
    private Instant simulatedNow;

    @Column(nullable = false)
    private int autoAdvanceSeconds;

    @Column(nullable = false)
    private Instant updatedAt;

    public Instant getSimulatedNow() { return simulatedNow; }
    public void setSimulatedNow(Instant simulatedNow) { this.simulatedNow = simulatedNow; }
    public int getAutoAdvanceSeconds() { return autoAdvanceSeconds; }
    public void setAutoAdvanceSeconds(int autoAdvanceSeconds) { this.autoAdvanceSeconds = autoAdvanceSeconds; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
