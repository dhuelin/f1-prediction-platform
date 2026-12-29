package dev.huelin.pitwallguru.auth.service;

import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.net.URL;
import java.util.Set;

@Component
public class AppleTokenVerifier {
    private static final Set<String> ISSUERS = Set.of("https://appleid.apple.com");

    private final DefaultJWTProcessor<SecurityContext> processor;
    private final Set<String> clientIds;

    /** @param clientIds APPLE_CLIENT_ID as a comma-separated list; the iPhone app's is its bundle id. */
    @org.springframework.beans.factory.annotation.Autowired
    public AppleTokenVerifier(@Value("${oauth2.apple.client-id}") String clientIds) throws Exception {
        this(clientIds, new URL("https://appleid.apple.com/auth/keys"));
    }

    AppleTokenVerifier(String clientIds, URL keys) {
        this.clientIds = ProviderTokens.parseClientIds(clientIds);
        if (this.clientIds.isEmpty()) {
            LoggerFactory.getLogger(AppleTokenVerifier.class)
                .warn("APPLE_CLIENT_ID is not set: every Apple sign-in will be rejected");
        }
        this.processor = ProviderTokens.processor(keys);
    }

    public AppleClaims verify(String idToken) throws Exception {
        JWTClaimsSet claims = processor.process(idToken, null);
        ProviderTokens.checkClaims(claims, clientIds, ISSUERS);
        String email = (String) claims.getClaim("email");
        String name = (String) claims.getClaim("name");
        return new AppleClaims(claims.getSubject(), email, name,
            GoogleTokenVerifier.isTrue(claims.getClaim("email_verified")));
    }

    public record AppleClaims(String subject, String email, String name, boolean emailVerified) {}
}
