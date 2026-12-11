package com.f1predict.auth.service;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.jwk.source.RemoteJWKSet;
import com.nimbusds.jose.proc.JWSVerificationKeySelector;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.net.URL;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Component
public class GoogleTokenVerifier {
    private final DefaultJWTProcessor<SecurityContext> processor;
    /** Google issues ID tokens with either form of the issuer. */
    private static final Set<String> ISSUERS = Set.of("accounts.google.com", "https://accounts.google.com");

    private final Set<String> clientIds;

    /**
     * @param clientIds GOOGLE_CLIENT_ID as a comma-separated list: the iOS, Android
     *                  and web client IDs. Each platform's tokens carry its own one (#199).
     */
    public GoogleTokenVerifier(@Value("${oauth2.google.client-id}") String clientIds) throws Exception {
        this.clientIds = parseClientIds(clientIds);
        if (this.clientIds.isEmpty()) {
            org.slf4j.LoggerFactory.getLogger(GoogleTokenVerifier.class)
                .warn("GOOGLE_CLIENT_ID is not set: every Google sign-in will be rejected");
        }
        JWKSource<SecurityContext> jwkSource = new RemoteJWKSet<>(
            new URL("https://www.googleapis.com/oauth2/v3/certs"));
        var keySelector = new JWSVerificationKeySelector<>(JWSAlgorithm.RS256, jwkSource);
        processor = new DefaultJWTProcessor<>();
        processor.setJWSKeySelector(keySelector);
    }

    public GoogleClaims verify(String idToken) throws Exception {
        JWTClaimsSet claims = processor.process(idToken, null);
        checkClaims(claims, clientIds);
        return new GoogleClaims(
            claims.getSubject(),
            (String) claims.getClaim("email"),
            (String) claims.getClaim("name"),
            isTrue(claims.getClaim("email_verified"))
        );
    }

    static Set<String> parseClientIds(String raw) {
        if (raw == null) return Set.of();
        return Arrays.stream(raw.split(","))
            .map(String::trim)
            .filter(id -> !id.isEmpty() && !"not-set".equals(id))
            .collect(Collectors.toUnmodifiableSet());
    }

    /** Audience must be one of our client IDs, and the issuer must be Google. */
    static void checkClaims(JWTClaimsSet claims, Set<String> clientIds) {
        List<String> audience = claims.getAudience();
        if (audience == null || audience.stream().noneMatch(a -> a != null && clientIds.contains(a))) {
            throw new IllegalArgumentException("Token audience mismatch");
        }
        if (claims.getIssuer() == null || !ISSUERS.contains(claims.getIssuer())) {
            throw new IllegalArgumentException("Token issuer mismatch");
        }
    }

    /** Providers send email_verified as a boolean or as the string "true". */
    static boolean isTrue(Object claim) {
        return Boolean.TRUE.equals(claim) || "true".equalsIgnoreCase(String.valueOf(claim));
    }

    public record GoogleClaims(String subject, String email, String name, boolean emailVerified) {}
}
