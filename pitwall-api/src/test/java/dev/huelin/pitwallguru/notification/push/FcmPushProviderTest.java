package dev.huelin.pitwallguru.notification.push;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class FcmPushProviderTest {

    @Test
    void eachNotificationTypeHasItsOwnAndroidChannel() {
        assertThat(FcmPushProvider.channelId("PREDICTION_REMINDER")).isEqualTo("prediction_reminder");
        assertThat(FcmPushProvider.channelId("RACE_START")).isEqualTo("race_start");
        assertThat(FcmPushProvider.channelId("RESULTS_PUBLISHED")).isEqualTo("results");
        assertThat(FcmPushProvider.channelId("SCORE_AMENDED")).isEqualTo("score_amended");
    }

    @Test
    void unknownOrMissingTypeUsesTheDefaultChannel() {
        assertThat(FcmPushProvider.channelId(null)).isEqualTo("default");
        assertThat(FcmPushProvider.channelId("SOMETHING_NEW")).isEqualTo("default");
    }
}
