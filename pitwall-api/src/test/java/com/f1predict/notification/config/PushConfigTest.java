package com.f1predict.notification.config;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;

class PushConfigTest {

    private static final String JSON = "{\"type\":\"service_account\",\"private_key\":\"-----BEGIN-----\\nabc\\n-----END-----\\n\"}";

    @Test
    void rawJsonIsUsedAsIs() {
        assertThat(new String(PushConfig.credentialsBytes("  " + JSON + "\n"), StandardCharsets.UTF_8)).isEqualTo(JSON);
    }

    @Test
    void base64IsDecoded() {
        String encoded = Base64.getEncoder().encodeToString(JSON.getBytes(StandardCharsets.UTF_8));
        assertThat(new String(PushConfig.credentialsBytes(encoded), StandardCharsets.UTF_8)).isEqualTo(JSON);
    }
}
