package dev.huelin.pitwallguru.auth.service;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** #452: a token as the iPhone app sends it, against keys served like Apple's. */
class AppleTokenVerifierTest {
    private static final String APP = "dev.huelin.pitwallguru";

    private final AtomicInteger requests = new AtomicInteger();
    private volatile long delayMillis;
    private volatile int failures;
    private RSAKey key;
    private HttpServer server;
    private URL keys;

    @BeforeEach
    void serveKeys() throws Exception {
        key = new RSAKeyGenerator(2048).keyID("k1").algorithm(JWSAlgorithm.RS256).generate();
        byte[] body = new JWKSet(key.toPublicJWK()).toString().getBytes(StandardCharsets.UTF_8);
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/keys", exchange -> {
            try {
                Thread.sleep(delayMillis);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            boolean fail = requests.incrementAndGet() <= failures;
            exchange.sendResponseHeaders(fail ? 503 : 200, fail ? -1 : body.length);
            if (!fail) exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        keys = new URL("http://127.0.0.1:" + server.getAddress().getPort() + "/keys");
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private String token(String audience, String issuer, Instant expiry) throws Exception {
        var jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID("k1").build(),
            new JWTClaimsSet.Builder().issuer(issuer).audience(audience).subject("001.abc")
                .claim("email", "a@privaterelay.appleid.com").claim("email_verified", "true")
                .expirationTime(Date.from(expiry)).build());
        jwt.sign(new RSASSASigner(key));
        return jwt.serialize();
    }

    private String token(String audience) throws Exception {
        return token(audience, "https://appleid.apple.com", Instant.now().plusSeconds(600));
    }

    @Test
    void acceptsTheAppsToken() throws Exception {
        var claims = new AppleTokenVerifier(APP + ",guru.pitwall.web", keys).verify(token(APP));

        assertThat(claims.subject()).isEqualTo("001.abc");
        assertThat(claims.email()).isEqualTo("a@privaterelay.appleid.com");
        assertThat(claims.emailVerified()).isTrue();
    }

    @Test
    void aSlowOrBrieflyFailingKeyServerDoesNotRefuseTheSignIn() throws Exception {
        delayMillis = 800;   // longer than the library's own limit of 500 ms
        failures = 1;
        assertThat(new AppleTokenVerifier(APP, keys).verify(token(APP)).subject()).isEqualTo("001.abc");
        assertThat(requests).hasValue(2);
    }

    @Test
    void refusesOtherAppsIssuersAndOldTokens() throws Exception {
        var verifier = new AppleTokenVerifier(APP, keys);
        assertThatThrownBy(() -> verifier.verify(token("dev.huelin.pitwallguru.app")))
            .hasMessage("Token audience mismatch: got [dev.huelin.pitwallguru.app], expected one of [" + APP + "]");
        assertThatThrownBy(() -> verifier.verify(token(APP, "https://evil.example", Instant.now().plusSeconds(600))))
            .hasMessageStartingWith("Token issuer mismatch");
        assertThatThrownBy(() -> verifier.verify(token(APP, "https://appleid.apple.com", Instant.now().minusSeconds(600))))
            .hasMessageContaining("Expired");
        assertThatThrownBy(() -> new AppleTokenVerifier("not-set", keys).verify(token(APP)))
            .hasMessageStartingWith("Token audience mismatch");
    }
}
