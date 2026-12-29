package dev.huelin.pitwallguru.scoring;

import dev.huelin.pitwallguru.scoring.service.SeasonPicksScoring;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class SeasonPicksScoringTest {

    private static final List<String> FINAL = List.of("NOR", "VER", "LEC", "PIA", "HAM");

    @Test
    void allThreeInPlaceScoreFull() {
        assertThat(SeasonPicksScoring.score(List.of("NOR", "VER", "LEC"), FINAL, 20)).isEqualTo(60);
    }

    @Test
    void topThreeInAnotherPlaceScoresHalf() {
        // VER right place, NOR and LEC in the top 3 but swapped.
        assertThat(SeasonPicksScoring.score(List.of("LEC", "VER", "NOR"), FINAL, 20)).isEqualTo(20 + 10 + 10);
    }

    @Test
    void outsideTheTopThreeScoresNothing() {
        assertThat(SeasonPicksScoring.score(List.of("PIA", "HAM", "ALO"), FINAL, 20)).isZero();
    }

    @Test
    void constructorNamesIgnoreCaseAndSpaces() {
        assertThat(SeasonPicksScoring.score(List.of(" mclaren", "Ferrari", "Red Bull"),
            List.of("McLaren", "Red Bull", "Ferrari"), 15)).isEqualTo(15 + 7 + 7);
    }

    @Test
    void fewerThanThreeFinishersStillScores() {
        assertThat(SeasonPicksScoring.score(List.of("NOR", "VER", "LEC"), List.of("NOR"), 20)).isEqualTo(20);
    }
}
