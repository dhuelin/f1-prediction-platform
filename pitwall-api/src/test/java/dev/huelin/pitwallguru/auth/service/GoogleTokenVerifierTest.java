package dev.huelin.pitwallguru.auth.service;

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
    private final Set<String> ids = ProviderTokens.parseClientIds(IOS + ", " + WEB + "," + ANDROID + ",");

    private static JWTClaimsSet token(String aud, String iss) {
        return new JWTClaimsSet.Builder().audience(aud).issuer(iss).subject("123").build();
    }

    @Test
    void parsesACommaSeparatedList() {
        assertThat(ids).containsExactlyInAnyOrder(IOS, WEB, ANDROID);
        assertThat(ProviderTokens.parseClientIds("not-set")).isEmpty();
        assertThat(ProviderTokens.parseClientIds(null)).isEmpty();
    }

    @Test
    void acceptsATokenForEachConfiguredClient() {
        for (String aud : ids) {
            assertThatCode(() -> ProviderTokens.checkClaims(token(aud, "https://accounts.google.com"), ids, GoogleTokenVerifier.ISSUERS))
                .doesNotThrowAnyException();
        }
        assertThatCode(() -> ProviderTokens.checkClaims(token(IOS, "accounts.google.com"), ids, GoogleTokenVerifier.ISSUERS))
            .doesNotThrowAnyException();
    }

    @Test
    void rejectsOtherAudiencesAndIssuers() {
        assertThatThrownBy(() -> ProviderTokens.checkClaims(token("someone-else.apps.googleusercontent.com", "accounts.google.com"), ids, GoogleTokenVerifier.ISSUERS))
            .hasMessageStartingWith("Token audience mismatch");
        assertThatThrownBy(() -> ProviderTokens.checkClaims(token(IOS, "https://evil.example"), ids, GoogleTokenVerifier.ISSUERS))
            .hasMessageStartingWith("Token issuer mismatch");
        assertThatThrownBy(() -> ProviderTokens.checkClaims(token(IOS, "accounts.google.com"), Set.of(), GoogleTokenVerifier.ISSUERS))
            .hasMessageStartingWith("Token audience mismatch");
    }
}
