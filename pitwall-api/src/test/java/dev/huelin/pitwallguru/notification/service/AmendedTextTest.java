package dev.huelin.pitwallguru.notification.service;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class AmendedTextTest {

    @Test
    void reasonCodes_becomeReadableText() {
        assertThat(NotificationService.amendedText("the Bahrain Grand Prix", "RULING_CANCELLED"))
            .isEqualTo("The Bahrain Grand Prix was cancelled, so it scores no points. Your score may have changed.");
        assertThat(NotificationService.amendedText("the Bahrain Grand Prix sprint", "POST_RACE_DSQ")).doesNotContain("POST_RACE");
        assertThat(NotificationService.amendedText("the Bahrain Grand Prix", "RESULTS_COMPLETED"))
            .isEqualTo("The full results of the Bahrain Grand Prix are in. Your score may have changed.");
        assertThat(NotificationService.amendedText("the Bahrain Grand Prix sprint", null)).startsWith("The results of the Bahrain Grand Prix sprint");
    }
}
