package dev.huelin.pitwallguru.notification.config;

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

    /** #453: Apple's key, as the deploy writes it to the server. */
    @Test
    void applesKeyWorksAsTextAndAsBase64() throws Exception {
        var generator = java.security.KeyPairGenerator.getInstance("EC");
        generator.initialize(new java.security.spec.ECGenParameterSpec("secp256r1"));
        String p8 = "-----BEGIN PRIVATE KEY-----\n"
            + Base64.getMimeEncoder(64, "\n".getBytes(StandardCharsets.UTF_8))
                .encodeToString(generator.generateKeyPair().getPrivate().getEncoded())
            + "\n-----END PRIVATE KEY-----\n";
        String encoded = Base64.getEncoder().encodeToString(p8.getBytes(StandardCharsets.UTF_8));

        for (String value : new String[] {p8, encoded}) {
            var key = com.eatthepath.pushy.apns.auth.ApnsSigningKey.loadFromInputStream(
                new java.io.ByteArrayInputStream(PushConfig.credentialsBytes(value)), "P46W22T3X8", "ABCDE12345");
            assertThat(key.getKeyId()).isEqualTo("ABCDE12345");
        }
    }
}
