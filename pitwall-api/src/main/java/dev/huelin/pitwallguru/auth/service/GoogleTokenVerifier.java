package dev.huelin.pitwallguru.auth.service;

import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.net.URL;
import java.util.Set;

@Component
public class GoogleTokenVerifier {
    private final DefaultJWTProcessor<SecurityContext> processor;
    /** Google issues ID tokens with either form of the issuer. */
    static final Set<String> ISSUERS = Set.of("accounts.google.com", "https://accounts.google.com");

    private final Set<String> clientIds;

    /**
     * @param clientIds GOOGLE_CLIENT_ID as a comma-separated list: the iOS, Android
     *                  and web client IDs. Each platform's tokens carry its own one (#199).
     */
    public GoogleTokenVerifier(@Value("${oauth2.google.client-id}") String clientIds) throws Exception {
        this.clientIds = ProviderTokens.parseClientIds(clientIds);
        if (this.clientIds.isEmpty()) {
            org.slf4j.LoggerFactory.getLogger(GoogleTokenVerifier.class)
                .warn("GOOGLE_CLIENT_ID is not set: every Google sign-in will be rejected");
        }
        processor = ProviderTokens.processor(new URL("https://www.googleapis.com/oauth2/v3/certs"));
    }

    public GoogleClaims verify(String idToken) throws Exception {
        JWTClaimsSet claims = processor.process(idToken, null);
        ProviderTokens.checkClaims(claims, clientIds, ISSUERS);
        return new GoogleClaims(
            claims.getSubject(),
            (String) claims.getClaim("email"),
            (String) claims.getClaim("name"),
            isTrue(claims.getClaim("email_verified"))
        );
    }

    /** Providers send email_verified as a boolean or as the string "true". */
    static boolean isTrue(Object claim) {
        return Boolean.TRUE.equals(claim) || "true".equalsIgnoreCase(String.valueOf(claim));
    }

    public record GoogleClaims(String subject, String email, String name, boolean emailVerified) {}
}
