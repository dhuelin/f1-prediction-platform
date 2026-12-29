package dev.huelin.pitwallguru.auth.service;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.jwk.source.JWKSourceBuilder;
import com.nimbusds.jose.proc.JWSVerificationKeySelector;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jose.util.DefaultResourceRetriever;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;
import java.net.URL;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/** What the ID tokens of Google and Apple have in common: signed keys, audience, issuer. */
final class ProviderTokens {
    private ProviderTokens() {}

    /**
     * Checks signature and expiry against the provider's published keys. The library
     * gives a key download half a second and one try, which is too little for a server
     * that asks rarely (#452).
     */
    static DefaultJWTProcessor<SecurityContext> processor(URL keys) {
        return processor(keys, Duration.ofSeconds(3));
    }

    static DefaultJWTProcessor<SecurityContext> processor(URL keys, Duration timeout) {
        int millis = (int) timeout.toMillis();
        JWKSource<SecurityContext> source = JWKSourceBuilder
            .create(keys, new DefaultResourceRetriever(millis, millis, JWKSourceBuilder.DEFAULT_HTTP_SIZE_LIMIT))
            .retrying(true)
            .outageTolerant(Duration.ofHours(24).toMillis())
            .build();
        var processor = new DefaultJWTProcessor<SecurityContext>();
        processor.setJWSKeySelector(new JWSVerificationKeySelector<>(JWSAlgorithm.RS256, source));
        return processor;
    }

    /** A comma-separated list: every app and web client has its own id. */
    static Set<String> parseClientIds(String raw) {
        if (raw == null) return Set.of();
        return Arrays.stream(raw.split(","))
            .map(String::trim)
            .filter(id -> !id.isEmpty() && !"not-set".equals(id))
            .collect(Collectors.toUnmodifiableSet());
    }

    /**
     * Audience must be one of our client ids, and the issuer the provider. The message
     * goes to the log: both values are public ids, nothing about the person.
     */
    static void checkClaims(JWTClaimsSet claims, Set<String> clientIds, Set<String> issuers) {
        List<String> audience = claims.getAudience();
        if (audience == null || audience.stream().noneMatch(a -> a != null && clientIds.contains(a))) {
            throw new IllegalArgumentException("Token audience mismatch: got " + audience + ", expected one of " + clientIds);
        }
        if (claims.getIssuer() == null || !issuers.contains(claims.getIssuer())) {
            throw new IllegalArgumentException("Token issuer mismatch: got " + claims.getIssuer());
        }
    }
}
