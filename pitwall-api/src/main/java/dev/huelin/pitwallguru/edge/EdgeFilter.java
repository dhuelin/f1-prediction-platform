package dev.huelin.pitwallguru.edge;

import dev.huelin.pitwallguru.analytics.controller.RaceTotalsController;
import dev.huelin.pitwallguru.f1data.controller.CalendarFeedController;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.UrlPathHelper;

import javax.crypto.SecretKey;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.function.Predicate;

/**
 * What the api-gateway used to do in front of the app, now done in it.
 *
 * <ol>
 *   <li><b>Authentication.</b> Requests under a protected prefix need a valid
 *       access token (Authorization: Bearer, or ?token= on /ws, since a browser
 *       cannot set headers on a WebSocket upgrade). Missing or bad token, or a
 *       refresh token: 401. Paths are matched decoded and normalised.</li>
 *   <li><b>Deleted accounts.</b> A valid token of an account that no longer
 *       exists is a 401, so deleting an account signs it out everywhere at
 *       once instead of when its access token expires (#204). One primary-key
 *       lookup per authenticated request.</li>
 *   <li><b>X-User-Id.</b> Controllers trust this header. Whatever the client
 *       sent is always removed, on every path, and replaced by the JWT's
 *       subject when there is one. Otherwise a client could name any user.</li>
 *   <li><b>No internal endpoints.</b> Any path with an "internal" segment is a
 *       404 from outside: those endpoints were for service-to-service calls
 *       that are now in-process.</li>
 *   <li><b>Rate limit on joining a league.</b> POST /leagues/join is the one
 *       place a code alone grants access to a private league, so each user
 *       gets 6 attempts back-to-back, then one every 10 seconds.</li>
 * </ol>
 *
 * The per-client limit on /auth is enforced by nginx at the edge
 * (.github/deploy/nginx-pitwall.conf), where the client address is reliable.
 */
public class EdgeFilter extends OncePerRequestFilter {

    /**
     * API path prefixes that require a valid JWT. Matched as "equals the prefix,
     * or the prefix followed by /", so a collection root such as POST /leagues
     * is covered and an unrelated /leaguesfoo is not.
     */
    static final List<String> PROTECTED_PREFIXES = List.of(
        "/auth/me",           // current-user profile and account deletion
        "/auth/profile",      // profile edits; the rest of /auth is pre-auth
        "/f1",
        "/predictions",
        "/leagues",
        "/scores",
        "/notifications",
        "/analytics",
        "/sim",
        "/ws"
    );

    private final SecretKey key;
    private final TokenBucketLimiter joinLimiter;
    private final Predicate<UUID> userExists;

    public EdgeFilter(String jwtSecret, TokenBucketLimiter joinLimiter, Predicate<UUID> userExists) {
        this.key = Keys.hmacShaKeyFor(jwtSecret.getBytes(StandardCharsets.UTF_8));
        this.joinLimiter = joinLimiter;
        this.userExists = userExists;
    }

    static boolean requiresAuth(String path) {
        // Calendar apps fetch the lock times without signing in (#394).
        if (path.equals(CalendarFeedController.PATH)) return false;
        // Asked by the owner's dashboard, with a key instead of an account.
        if (path.equals(RaceTotalsController.PATH)) return false;
        return PROTECTED_PREFIXES.stream()
            .anyMatch(prefix -> path.equals(prefix) || path.startsWith(prefix + "/"));
    }

    static boolean isInternal(String path) {
        return Arrays.stream(path.split("/")).anyMatch("internal"::equalsIgnoreCase);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        // The decoded, normalised path, which is what Spring MVC routes on. The raw
        // request URI would let /%70redictions/... or /leagues;x/... slip past
        // the prefix checks while still reaching the /predictions controller.
        String path = UrlPathHelper.defaultInstance.getPathWithinApplication(request);

        if (isInternal(path)) {
            response.sendError(HttpServletResponse.SC_NOT_FOUND);
            return;
        }

        // CORS preflights carry no credentials; the CORS filter ahead of this one answers them.
        if ("OPTIONS".equalsIgnoreCase(request.getMethod()) || !requiresAuth(path)) {
            chain.doFilter(new UserIdRequest(request, null), response);
            return;
        }

        String userId = verifiedUserId(request, path);
        if (userId == null) {
            response.sendError(HttpServletResponse.SC_UNAUTHORIZED);
            return;
        }

        if ("POST".equalsIgnoreCase(request.getMethod()) && path.equals("/leagues/join")
                && !joinLimiter.tryAcquire(userId)) {
            response.setHeader(HttpHeaders.RETRY_AFTER, "10");
            response.sendError(429);
            return;
        }

        chain.doFilter(new UserIdRequest(request, userId), response);
    }

    /** The JWT subject, or null if there is no valid token. */
    private String verifiedUserId(HttpServletRequest request, String path) {
        String token = null;
        String authHeader = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            token = authHeader.substring(7);
        } else if (path.equals("/ws") || path.startsWith("/ws/")) {
            token = request.getParameter("token");
        }
        if (token == null || token.isBlank()) {
            return null;
        }
        try {
            Claims claims = Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload();
            // Refresh tokens are signed with the same key but are only for
            // POST /auth/refresh. Accepting one here would make it a 30-day
            // access token that keeps working after logout.
            if ("refresh".equals(claims.get("type", String.class))) {
                return null;
            }
            String subject = claims.getSubject();
            if (subject == null || subject.isBlank()) {
                return null;
            }
            // Subjects are user ids; anything else is not a token we issued.
            return userExists.test(UUID.fromString(subject)) ? subject : null;
        } catch (JwtException | IllegalArgumentException e) {
            return null;
        }
    }
}
