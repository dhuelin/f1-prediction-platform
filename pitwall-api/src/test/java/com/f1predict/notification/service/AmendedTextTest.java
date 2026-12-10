package com.f1predict.notification.service;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class AmendedTextTest {

    @Test
    void reasonCodes_becomeReadableText() {
        assertThat(NotificationService.amendedText("2026-06", "RULING_CANCELLED"))
            .isEqualTo("Race 2026-06 was cancelled, so it scores no points. Your score may have changed.");
        assertThat(NotificationService.amendedText("2026-03", "POST_RACE_DSQ")).doesNotContain("POST_RACE");
        assertThat(NotificationService.amendedText("2026-03", null)).startsWith("The results of race 2026-03");
    }
}
