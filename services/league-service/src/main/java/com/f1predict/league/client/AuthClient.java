package com.f1predict.league.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Component
public class AuthClient {

    private static final Logger log = LoggerFactory.getLogger(AuthClient.class);

    @JsonIgnoreProperties(ignoreUnknown = true)
    record UserSummary(UUID id, String username) {}

    private final RestClient restClient;

    public AuthClient(@Value("${services.auth-url}") String authUrl) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(2000);
        factory.setReadTimeout(3000);
        this.restClient = RestClient.builder()
            .baseUrl(authUrl)
            .requestFactory(factory)
            .build();
    }

    /**
     * Usernames by user id. Returns an empty map if the auth service is unavailable,
     * so a member list still loads (without names) during an auth outage.
     */
    /** Ids per request, keeping the query string well under Tomcat's 8 KB header limit. */
    static final int BATCH_SIZE = 100;

    public Map<UUID, String> getUsernames(Collection<UUID> userIds) {
        if (userIds.isEmpty()) return Map.of();
        List<UUID> all = List.copyOf(userIds);
        Map<UUID, String> result = new HashMap<>();
        try {
            for (int i = 0; i < all.size(); i += BATCH_SIZE) {
                String ids = all.subList(i, Math.min(i + BATCH_SIZE, all.size())).stream()
                    .map(UUID::toString).collect(Collectors.joining(","));
                List<UserSummary> users = restClient.get()
                    .uri("/auth/internal/users?ids={ids}", ids)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
                if (users == null) continue;
                for (UserSummary u : users) {
                    if (u.id() != null && u.username() != null) result.putIfAbsent(u.id(), u.username());
                }
            }
        } catch (RestClientException e) {
            log.warn("Auth service unavailable for username lookup — returning members without names: {}", e.toString());
        }
        return result;
    }
}
