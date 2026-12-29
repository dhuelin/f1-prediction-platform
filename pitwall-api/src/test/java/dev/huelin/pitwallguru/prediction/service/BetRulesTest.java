package dev.huelin.pitwallguru.prediction.service;

import dev.huelin.pitwallguru.prediction.dto.BonusBetRequest;
import dev.huelin.pitwallguru.prediction.model.BetType;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BetRulesTest {

    private static BonusBetRequest bet(BetType type, String value) {
        return new BonusBetRequest(type, 10, value);
    }

    @Test
    void normalisesValuesToWhatScoringCompares() {
        List<BonusBetRequest> out = BetRules.normalise(List.of(
            bet(BetType.FASTEST_LAP, " ver "),
            bet(BetType.SC_DEPLOYED, "YES"),
            bet(BetType.SC_COUNT, "02")));
        assertThat(out).extracting(BonusBetRequest::betValue).containsExactly("VER", "true", "2");
    }

    @Test
    void allowsSeveralDnfDriversButNotTheSameTwice() {
        assertThat(BetRules.normalise(List.of(
            bet(BetType.DNF_DSQ_DNS, "HAM"), bet(BetType.DNF_DSQ_DNS, "ALO")))).hasSize(2);
        assertThatThrownBy(() -> BetRules.normalise(List.of(
            bet(BetType.DNF_DSQ_DNS, "HAM"), bet(BetType.DNF_DSQ_DNS, "ham"))))
            .isInstanceOf(InvalidBetException.class)
            .hasMessageContaining("HAM is picked twice");
    }

    @Test
    void rejectsASecondBetOfASingleType() {
        assertThatThrownBy(() -> BetRules.normalise(List.of(
            bet(BetType.FASTEST_LAP, "VER"), bet(BetType.FASTEST_LAP, "LEC"))))
            .isInstanceOf(InvalidBetException.class)
            .hasMessageStartingWith("Fastest lap");
    }

    @Test
    void rejectsValuesTheEngineCannotScore() {
        assertThatThrownBy(() -> BetRules.normalise(List.of(bet(BetType.FASTEST_LAP, "Max V"))))
            .isInstanceOf(InvalidBetException.class);
        assertThatThrownBy(() -> BetRules.normalise(List.of(bet(BetType.SC_DEPLOYED, "maybe"))))
            .isInstanceOf(InvalidBetException.class);
        assertThatThrownBy(() -> BetRules.normalise(List.of(bet(BetType.SC_COUNT, "11"))))
            .isInstanceOf(InvalidBetException.class);
    }
}
