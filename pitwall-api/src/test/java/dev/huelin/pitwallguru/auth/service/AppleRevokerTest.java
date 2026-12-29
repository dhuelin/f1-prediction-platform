package dev.huelin.pitwallguru.auth.service;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.crypto.ECDSAVerifier;
import com.nimbusds.jwt.SignedJWT;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.net.URLDecoder;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;
import java.util.Set;

import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** #386: the calls Apple expects when an account is deleted. */
class AppleRevokerTest {
    private static final String APP = "dev.huelin.pitwallguru";

    private final WireMockServer apple = new WireMockServer(0);
    private final AppleTokenVerifier verifier = mock(AppleTokenVerifier.class);
    private KeyPair keys;
    private String pem;

    @BeforeEach
    void setUp() throws Exception {
        apple.start();
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        keys = generator.generateKeyPair();
        pem = "-----BEGIN PRIVATE KEY-----\n"
            + Base64.getMimeEncoder(64, "\n".getBytes(UTF_8)).encodeToString(keys.getPrivate().getEncoded())
            + "\n-----END PRIVATE KEY-----\n";
        when(verifier.verify("id.jwt")).thenReturn(new AppleTokenVerifier.AppleClaims("sub-1", null, null, false));
        apple.stubFor(post("/auth/token").willReturn(okJson(
            "{\"access_token\":\"a\",\"token_type\":\"Bearer\",\"expires_in\":3600,\"refresh_token\":\"r+1\",\"id_token\":\"id.jwt\"}")));
        apple.stubFor(post("/auth/revoke").willReturn(ok()));
    }

    @AfterEach
    void stop() {
        apple.stop();
    }

    private AppleRevoker revoker(String authKey) {
        return new AppleRevoker(verifier, APP, "TEAM123456", "KEY1234567", authKey, "http://localhost:" + apple.port());
    }

    @Test
    void tradesTheCodeAndRevokesTheToken() throws Exception {
        // As the server's .env carries it.
        revoker(Base64.getEncoder().encodeToString(pem.getBytes(UTF_8))).revoke("c0de", Set.of("sub-1"));

        apple.verify(postRequestedFor(urlEqualTo("/auth/token"))
            .withFormParam("client_id", equalTo(APP))
            .withFormParam("code", equalTo("c0de"))
            .withFormParam("grant_type", equalTo("authorization_code")));
        apple.verify(postRequestedFor(urlEqualTo("/auth/revoke"))
            .withFormParam("client_id", equalTo(APP))
            .withFormParam("token", equalTo("r+1"))
            .withFormParam("token_type_hint", equalTo("refresh_token")));

        String body = apple.findAll(postRequestedFor(urlEqualTo("/auth/revoke"))).get(0).getBodyAsString();
        String secret = URLDecoder.decode(body.replaceAll(".*client_secret=([^&]+).*", "$1"), UTF_8);
        SignedJWT jwt = SignedJWT.parse(secret);
        assertThat(jwt.verify(new ECDSAVerifier((ECPublicKey) keys.getPublic()))).isTrue();
        assertThat(jwt.getHeader().getAlgorithm()).isEqualTo(JWSAlgorithm.ES256);
        assertThat(jwt.getHeader().getKeyID()).isEqualTo("KEY1234567");
        assertThat(jwt.getJWTClaimsSet().getIssuer()).isEqualTo("TEAM123456");
        assertThat(jwt.getJWTClaimsSet().getSubject()).isEqualTo(APP);
        assertThat(jwt.getPayload().toString()).contains("\"aud\":\"https://appleid.apple.com\"");
    }

    @Test
    void anotherAppleAccountsCode_revokesNothing() {
        revoker(pem).revoke("c0de", Set.of("someone-else"));
        apple.verify(0, postRequestedFor(urlEqualTo("/auth/revoke")));
    }

    @Test
    void neverThrows_whenAppleRefusesOrTheKeyIsMissingOrBroken() {
        apple.stubFor(post("/auth/token").willReturn(badRequest().withBody("{\"error\":\"invalid_grant\"}")));
        assertThatCode(() -> {
            revoker(pem).revoke("c0de", Set.of("sub-1"));
            revoker("").revoke("c0de", Set.of("sub-1"));
            revoker("not a key").revoke("c0de", Set.of("sub-1"));
            revoker(pem).revoke(null, Set.of("sub-1"));
        }).doesNotThrowAnyException();
        apple.verify(1, postRequestedFor(urlEqualTo("/auth/token")));
        apple.verify(0, postRequestedFor(urlEqualTo("/auth/revoke")));
    }
}
