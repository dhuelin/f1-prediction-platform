package com.f1predict.gateway.config;

import io.jsonwebtoken.*;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;

@Component
public class JwtGatewayFilter implements GlobalFilter, Ordered {

    private static final String USER_ID_HEADER = "X-User-Id";

    /**
     * API path prefixes that require a valid JWT.
     * Everything else (auth endpoints, static web assets, etc.) passes through unauthenticated.
     * Add a prefix here when you add a new protected backend service.
     */
    private static final java.util.List<String> PROTECTED_PREFIXES = java.util.List.of(
        "/auth/me",           // current-user profile — must stay before /auth/ catch-all
        "/f1/",
        "/predictions/",
        "/leagues/",
        "/scores/",
        "/notifications/",
        "/analytics/",
        "/ws/"
    );

    /**
     * Matches an "internal" path segment, e.g. /leagues/{id}/internal/members.
     * Service-to-service endpoints use this segment and must never be reachable
     * from outside the Docker network.
     */
    private static final java.util.regex.Pattern INTERNAL_SEGMENT =
        java.util.regex.Pattern.compile("(^|/)internal(/|;|$)", java.util.regex.Pattern.CASE_INSENSITIVE);

    private final SecretKey key;

    public JwtGatewayFilter(@Value("${jwt.secret}") String secret) {
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        String path = exchange.getRequest().getPath().value();

        if (isInternalPath(path)) {
            exchange.getResponse().setStatusCode(HttpStatus.NOT_FOUND);
            return exchange.getResponse().setComplete();
        }

        // Only apply JWT validation to known protected API prefixes.
        // /auth/** and all static web assets pass through without a token.
        boolean requiresAuth = PROTECTED_PREFIXES.stream().anyMatch(path::startsWith);
        if (!requiresAuth) {
            return chain.filter(exchange);
        }

        String token = resolveToken(exchange);
        if (token == null) {
            exchange.getResponse().setStatusCode(HttpStatus.UNAUTHORIZED);
            return exchange.getResponse().setComplete();
        }

        try {
            Claims claims = Jwts.parser()
                .verifyWith(key)
                .build()
                .parseSignedClaims(token)
                .getPayload();

            String userId = claims.getSubject();
            if (userId == null || userId.isBlank()) {
                exchange.getResponse().setStatusCode(HttpStatus.UNAUTHORIZED);
                return exchange.getResponse().setComplete();
            }
            // Strip any client-supplied X-User-Id before setting the verified value —
            // without this a malicious client could inject an arbitrary user ID by setting
            // the header before the gateway appends the JWT-derived one.
            ServerWebExchange mutated = exchange.mutate()
                .request(r -> r.headers(headers -> {
                    headers.remove(USER_ID_HEADER);
                    headers.add(USER_ID_HEADER, userId);
                }))
                .build();
            return chain.filter(mutated);
        } catch (JwtException e) {
            exchange.getResponse().setStatusCode(HttpStatus.UNAUTHORIZED);
            return exchange.getResponse().setComplete();
        }
    }


    public static boolean isInternalPath(String rawPath) {
        String decoded = rawPath;
        // Decode repeatedly so double-encoded segments (%2569nternal) are caught too.
        for (int i = 0; i < 3; i++) {
            String next;
            try {
                next = java.net.URLDecoder.decode(decoded.replace("+", "%2B"), StandardCharsets.UTF_8);
            } catch (IllegalArgumentException e) {
                return true; // malformed encoding: refuse rather than guess
            }
            if (next.equals(decoded)) break;
            decoded = next;
        }
        return INTERNAL_SEGMENT.matcher(decoded.replace('\\', '/')).find();
    }

    // WebSocket clients cannot send Authorization headers during the HTTP upgrade handshake,
    // so we also accept the JWT via ?token= query param on /ws/** paths.
    private String resolveToken(ServerWebExchange exchange) {
        String authHeader = exchange.getRequest().getHeaders().getFirst(HttpHeaders.AUTHORIZATION);
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            return authHeader.substring(7);
        }
        String path = exchange.getRequest().getPath().value();
        if (path.startsWith("/ws/")) {
            return exchange.getRequest().getQueryParams().getFirst("token");
        }
        return null;
    }

    @Override
    public int getOrder() {
        return -1; // Run before other filters
    }
}
