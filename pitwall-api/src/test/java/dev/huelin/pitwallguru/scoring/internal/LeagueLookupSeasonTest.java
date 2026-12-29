package dev.huelin.pitwallguru.scoring.internal;

import org.junit.jupiter.api.Test;

import java.time.Year;

import static org.assertj.core.api.Assertions.assertThat;

/** Scoring reads a race's season from its id to pick the league's rules (#298). */
class LeagueLookupSeasonTest {

    @Test
    void seasonFromRaceId() {
        assertThat(LeagueLookup.seasonOf("2026-05")).isEqualTo(2026);
        assertThat(LeagueLookup.seasonOf("2027-24")).isEqualTo(2027);
    }

    @Test
    void noSeasonInTheId_isThisYear() {
        int now = Year.now().getValue();
        assertThat(LeagueLookup.seasonOf(null)).isEqualTo(now);
        assertThat(LeagueLookup.seasonOf("abc")).isEqualTo(now);
        assertThat(LeagueLookup.seasonOf("x-1")).isEqualTo(now);
        assertThat(LeagueLookup.seasonOf("-05")).isEqualTo(now);
    }
}
