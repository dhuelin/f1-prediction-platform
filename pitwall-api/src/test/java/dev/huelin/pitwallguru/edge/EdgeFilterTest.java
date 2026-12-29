package dev.huelin.pitwallguru.edge;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Collections;
import java.util.Date;

import static org.assertj.core.api.Assertions.assertThat;

class EdgeFilterTest {

    private static final String SECRET = "test-secret-that-is-long-enough-for-hmac-sha-256";
    private static final String USER = "6b0c1f6e-3d1c-4c55-9a39-2c3f0b6f4a11";

    private static final String DELETED = "0e9d7a41-1c55-4b0a-8f7e-5d7f2f0d9b22";

    private final EdgeFilter filter = new EdgeFilter(SECRET,
        new TokenBucketLimiter(1, 60, 10, Clock.fixed(Instant.EPOCH, ZoneOffset.UTC)),
        id -> !id.toString().equals(DELETED));

    private static String token(String subject) {
        return Jwts.builder().subject(subject)
            .expiration(Date.from(Instant.now().plusSeconds(60)))
            .signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8)))
            .compact();
    }

    private record Result(int status, HttpServletRequest forwarded) {}

    private Result run(MockHttpServletRequest request) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        return new Result(response.getStatus(), (HttpServletRequest) chain.getRequest());
    }

    @Test
    void protectedPathWithoutTokenIs401() throws Exception {
        assertThat(run(new MockHttpServletRequest("GET", "/leagues/mine")).status()).isEqualTo(401);
    }

    @Test
    void tokenOfADeletedAccountIs401() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/leagues/mine");
        req.addHeader("Authorization", "Bearer " + token(DELETED));
        assertThat(run(req).status()).isEqualTo(401);
    }

    @Test
    void tokenWhoseSubjectIsNotAUserIdIs401() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/leagues/mine");
        req.addHeader("Authorization", "Bearer " + token("not-a-uuid"));
        assertThat(run(req).status()).isEqualTo(401);
    }

    @Test
    void simulationControlsNeedAToken() throws Exception {
        // A forged X-User-Id must not reach the /sim admin check.
        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/sim/advance");
        req.addHeader("X-User-Id", USER);
        assertThat(run(req).status()).isEqualTo(401);
    }

    @Test
    void invitePreviewIsPublicAndCarriesNoUserId() throws Exception {
        // Logged-out visitors open invite links (#179); a forged X-User-Id is dropped.
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/invites/ABCDEFGHJK");
        req.addHeader("X-User-Id", USER);
        Result r = run(req);
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.forwarded().getHeader("X-User-Id")).isNull();
    }

    @Test
    void onlyTheCalendarFeedOfF1IsPublic() throws Exception {
        // Calendar apps can't sign in (#394).
        assertThat(run(new MockHttpServletRequest("GET", "/f1/calendar.ics")).status()).isEqualTo(200);
        assertThat(run(new MockHttpServletRequest("GET", "/f1/calendar/current")).status()).isEqualTo(401);
        assertThat(run(new MockHttpServletRequest("GET", "/f1/calendar.ics/x")).status()).isEqualTo(401);
    }

    @Test
    void collectionRootIsProtectedToo() throws Exception {
        assertThat(run(new MockHttpServletRequest("POST", "/leagues")).status()).isEqualTo(401);
    }

    @Test
    void validTokenSetsUserIdAndDropsTheClientsOwn() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/leagues/mine");
        req.addHeader("Authorization", "Bearer " + token(USER));
        req.addHeader("X-User-Id", "someone-else");
        Result r = run(req);
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.forwarded().getHeader("X-User-Id")).isEqualTo(USER);
        assertThat(Collections.list(r.forwarded().getHeaders("X-User-Id"))).containsExactly(USER);
    }

    @Test
    void badSignatureIs401() throws Exception {
        String forged = Jwts.builder().subject(USER)
            .signWith(Keys.hmacShaKeyFor("another-secret-that-is-also-long-enough-xx".getBytes(StandardCharsets.UTF_8)))
            .compact();
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/predictions/R1");
        req.addHeader("Authorization", "Bearer " + forged);
        assertThat(run(req).status()).isEqualTo(401);
    }

    @Test
    void publicPathPassesButNeverCarriesAClientUserId() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/auth/login");
        req.addHeader("X-User-Id", USER);
        Result r = run(req);
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.forwarded().getHeader("X-User-Id")).isNull();
        assertThat(Collections.list(r.forwarded().getHeaderNames())).doesNotContain("X-User-Id");
    }

    @Test
    void webSocketAcceptsTokenAsQueryParameter() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/ws");
        req.setParameter("token", token(USER));
        assertThat(run(req).status()).isEqualTo(200);
    }

    @Test
    void queryTokenIsOnlyAcceptedOnWebSocket() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/leagues/mine");
        req.setParameter("token", token(USER));
        assertThat(run(req).status()).isEqualTo(401);
    }

    @Test
    void internalPathsAre404FromOutside() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/predictions/R1/internal/all");
        req.addHeader("Authorization", "Bearer " + token(USER));
        assertThat(run(req).status()).isEqualTo(404);
    }

    @Test
    void preflightNeedsNoToken() throws Exception {
        assertThat(run(new MockHttpServletRequest("OPTIONS", "/leagues")).status()).isEqualTo(200);
    }

    @Test
    void joiningIsLimitedPerUser() throws Exception {
        int allowed = 0;
        for (int i = 0; i < 10; i++) {
            MockHttpServletRequest req = new MockHttpServletRequest("POST", "/leagues/join");
            req.addHeader("Authorization", "Bearer " + token(USER));
            if (run(req).status() == 200) allowed++;
        }
        assertThat(allowed).isEqualTo(6);

        MockHttpServletRequest other = new MockHttpServletRequest("POST", "/leagues/join");
        other.addHeader("Authorization", "Bearer " + token("7c2e5a90-8b3d-4f1e-9a6c-1d2e3f4a5b6c"));
        assertThat(run(other).status()).isEqualTo(200);
    }

    @Test
    void percentEncodedPathsAreStillProtected() throws Exception {
        assertThat(run(new MockHttpServletRequest("GET", "/%70redictions/R1")).status()).isEqualTo(401);
        assertThat(run(new MockHttpServletRequest("GET", "/%661/calendar/current")).status()).isEqualTo(401);
        assertThat(run(new MockHttpServletRequest("GET", "/%77s")).status()).isEqualTo(401);
    }

    @Test
    void percentEncodedInternalSegmentIsStill404() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/predictions/R1/%69nternal/all");
        req.addHeader("Authorization", "Bearer " + token(USER));
        assertThat(run(req).status()).isEqualTo(404);
    }

    @Test
    void pathParametersDoNotHideAProtectedPrefix() throws Exception {
        assertThat(run(new MockHttpServletRequest("GET", "/leagues;x/mine")).status()).isEqualTo(401);
    }

    @Test
    void refreshTokenIsNotAnAccessToken() throws Exception {
        String refresh = Jwts.builder().subject(USER).claim("type", "refresh")
            .expiration(Date.from(Instant.now().plusSeconds(60)))
            .signWith(Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8)))
            .compact();
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/leagues/mine");
        req.addHeader("Authorization", "Bearer " + refresh);
        assertThat(run(req).status()).isEqualTo(401);
    }

    @Test
    void profileEditsNeedAToken() throws Exception {
        assertThat(run(new MockHttpServletRequest("PATCH", "/auth/profile")).status()).isEqualTo(401);
    }
}
