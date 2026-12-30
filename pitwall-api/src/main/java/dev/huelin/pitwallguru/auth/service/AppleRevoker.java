package dev.huelin.pitwallguru.auth.service;

import io.jsonwebtoken.Jwts;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.Map;
import java.util.Set;

/**
 * Ends the link between a deleted account and the person's Apple Account, which
 * Apple requires of apps with Sign in with Apple (guideline 5.1.1(v), #386).
 *
 * The app asks Apple for a fresh authorization code just before the deletion. We
 * trade it for a token and revoke that at once, so no Apple token is ever stored,
 * and accounts made before this existed are covered too.
 */
@Component
public class AppleRevoker {
    private static final Logger log = LoggerFactory.getLogger(AppleRevoker.class);
    private static final String APPLE = "https://appleid.apple.com";

    private final AppleTokenVerifier verifier;
    private final RestClient apple;
    private final String appId;
    private final String teamId;
    private final String keyId;
    private final PrivateKey key;

    @Autowired
    public AppleRevoker(AppleTokenVerifier verifier,
                        @Value("${oauth2.apple.app-id}") String appId,
                        @Value("${oauth2.apple.team-id:}") String teamId,
                        @Value("${oauth2.apple.key-id:}") String keyId,
                        @Value("${oauth2.apple.auth-key:}") String authKey) {
        this(verifier, appId, teamId, keyId, authKey, APPLE);
    }

    AppleRevoker(AppleTokenVerifier verifier, String appId, String teamId, String keyId, String authKey, String baseUrl) {
        this.verifier = verifier;
        this.appId = appId;
        this.teamId = teamId;
        this.keyId = keyId;
        this.key = key(teamId, keyId, authKey);
        // Bounded, so a hanging Apple cannot pile up background threads.
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3_000);
        factory.setReadTimeout(5_000);
        this.apple = RestClient.builder().baseUrl(baseUrl).requestFactory(factory).build();
    }

    /**
     * In the background, so that a slow Apple can't make a finished deletion look
     * failed; the code lasts long enough. Never throws: the account is already gone, and Apple's side can also be ended by hand.
     *
     * @param code     from the app, valid for five minutes and only once; may be null
     * @param subjects the Apple ids that were linked to the deleted account
     */
    @Async
    public void revoke(String code, Set<String> subjects) {
        if (code == null || code.isBlank()) return;
        if (key == null) {
            log.error("Apple sign-in not revoked for a deleted account: no Sign in with Apple key on this server");
            return;
        }
        String step = "code exchange";
        try {
            Map<String, Object> tokens = post("/auth/token", "code", code, "grant_type", "authorization_code");
            // The code must be for the account that was deleted, not for another Apple Account on the phone.
            step = "identity check";
            if (!subjects.contains(verifier.verify(text(tokens, "id_token")).subject())) {
                log.warn("Apple sign-in not revoked for a deleted account: the code belongs to another Apple Account");
                return;
            }
            step = "revocation";
            post("/auth/revoke", "token", text(tokens, "refresh_token"), "token_type_hint", "refresh_token");
            log.info("Apple sign-in revoked for a deleted account");
        } catch (RestClientResponseException e) {
            // Apple's answer is a short code such as invalid_grant, nothing about the person.
            String answer = e.getResponseBodyAsString().replaceAll("[^\\x20-\\x7e]", " ");
            log.error("Apple sign-in not revoked for a deleted account: {} answered {} {}", step,
                e.getStatusCode().value(), answer.substring(0, Math.min(answer.length(), 200)));
        } catch (Exception e) {
            // Only the kind of error: the message could repeat a token.
            log.error("Apple sign-in not revoked for a deleted account: {} failed: {}", step, e.getClass().getSimpleName());
        }
    }

    private Map<String, Object> post(String path, String... fields) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("client_id", appId);
        form.add("client_secret", clientSecret());
        for (int i = 0; i < fields.length; i += 2) form.add(fields[i], fields[i + 1]);
        return apple.post().uri(path)
            .contentType(MediaType.APPLICATION_FORM_URLENCODED)
            .body(form)
            .retrieve()
            .body(new ParameterizedTypeReference<>() {});
    }

    private static String text(Map<String, Object> answer, String field) {
        if (answer == null || !(answer.get(field) instanceof String value)) {
            throw new IllegalStateException("no " + field);
        }
        return value;
    }

    /** Apple's "client secret" is a short-lived token signed with our key. */
    private String clientSecret() {
        Instant now = Instant.now();
        return Jwts.builder()
            .header().keyId(keyId).and()
            .issuer(teamId)
            .subject(appId)
            .audience().single(APPLE)
            .issuedAt(Date.from(now))
            .expiration(Date.from(now.plusSeconds(300)))
            .signWith(key, Jwts.SIG.ES256)
            .compact();
    }

    /** Null, with a line in the log, when the key is missing or unreadable: everything else must still start. */
    private static PrivateKey key(String teamId, String keyId, String authKey) {
        if (isMissing(teamId) || isMissing(keyId) || isMissing(authKey)) {
            log.warn("Sign in with Apple key not configured: deleting an account will not revoke it at Apple");
            return null;
        }
        try {
            // The .p8 text itself or, as in the server's .env, base64 of it.
            String pem = authKey.strip();
            if (!pem.startsWith("-----BEGIN")) pem = new String(Base64.getDecoder().decode(pem), StandardCharsets.UTF_8);
            byte[] der = Base64.getMimeDecoder().decode(pem.replaceAll("-----[A-Z ]+-----", ""));
            return KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(der));
        } catch (Exception e) {
            log.error("Sign in with Apple key is not readable: deleting an account will not revoke it at Apple");
            return null;
        }
    }

    private static boolean isMissing(String value) {
        return value == null || value.isBlank() || "not-set".equals(value);
    }
}
