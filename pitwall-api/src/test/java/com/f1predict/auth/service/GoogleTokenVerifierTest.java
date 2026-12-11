package com.f1predict.auth.service;

import com.nimbusds.jwt.JWTClaimsSet;
import org.junit.jupiter.api.Test;

import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** #199: tokens from the iOS, Android and web clients all verify. */
class GoogleTokenVerifierTest {

    private static final String IOS = "382282955392-ios.apps.googleusercontent.com";
    private static final String WEB = "382282955392-web.apps.googleusercontent.com";
    private static final String ANDROID = "382282955392-android.apps.googleusercontent.com";
    private final Set<String> ids = GoogleTokenVerifier.parseClientIds(IOS + ", " + WEB + "," + ANDROID + ",");

    private static JWTClaimsSet token(String aud, String iss) {
        return new JWTClaimsSet.Builder().audience(aud).issuer(iss).subject("123").build();
    }

    @Test
    void parsesACommaSeparatedList() {
        assertThat(ids).containsExactlyInAnyOrder(IOS, WEB, ANDROID);
        assertThat(GoogleTokenVerifier.parseClientIds("not-set")).isEmpty();
        assertThat(GoogleTokenVerifier.parseClientIds(null)).isEmpty();
    }

    @Test
    void acceptsATokenForEachConfiguredClient() {
        for (String aud : ids) {
            assertThatCode(() -> GoogleTokenVerifier.checkClaims(token(aud, "https://accounts.google.com"), ids))
                .doesNotThrowAnyException();
        }
        assertThatCode(() -> GoogleTokenVerifier.checkClaims(token(IOS, "accounts.google.com"), ids))
            .doesNotThrowAnyException();
    }

    @Test
    void rejectsOtherAudiencesAndIssuers() {
        assertThatThrownBy(() -> GoogleTokenVerifier.checkClaims(token("someone-else.apps.googleusercontent.com", "accounts.google.com"), ids))
            .hasMessage("Token audience mismatch");
        assertThatThrownBy(() -> GoogleTokenVerifier.checkClaims(token(IOS, "https://evil.example"), ids))
            .hasMessage("Token issuer mismatch");
        assertThatThrownBy(() -> GoogleTokenVerifier.checkClaims(token(IOS, "accounts.google.com"), Set.of()))
            .hasMessage("Token audience mismatch");
    }
}
