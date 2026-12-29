package dev.huelin.pitwallguru.f1data.client;

import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1LapDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1MeetingDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1PositionDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1RaceControlDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1SessionDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.time.Instant;
import java.util.Collections;
import java.util.List;
import java.util.Map;

public class OpenF1Client {
    private static final Logger log = LoggerFactory.getLogger(OpenF1Client.class);
    /** After a refused or failed sign-in, wait this long before the next one. */
    private static final Duration SIGN_IN_PAUSE = Duration.ofMinutes(1);
    /** Replace a token this long before it runs out. */
    private static final Duration EXPIRY_MARGIN = Duration.ofMinutes(1);

    private final RestClient restClient;
    private final RestClient signInClient;
    private final String username;
    private final String password;
    private String token;
    private Instant nextSignIn = Instant.EPOCH;

    public OpenF1Client(String baseUrl) {
        this(baseUrl, "", "");
    }

    /** @param username an OpenF1 account, needed only while a session runs; blank = none. */
    public OpenF1Client(String baseUrl, String username, String password) {
        // Bounded so a hanging upstream cannot pile up poller or request threads.
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3_000);
        factory.setReadTimeout(10_000);
        this.username = username;
        this.password = password;
        this.signInClient = RestClient.builder().baseUrl(baseUrl).requestFactory(factory).build();
        this.restClient = signInClient.mutate().requestInterceptor((request, body, execution) -> {
            String bearer = token();
            if (bearer != null) request.getHeaders().setBearerAuth(bearer);
            var response = execution.execute(request, body);
            if (bearer != null && response.getStatusCode().value() == 401) forget(bearer);
            return response;
        }).build();
    }

    /** Null without an account, or when signing in fails: finished sessions need no token. */
    private synchronized String token() {
        if (username.isBlank() || password.isBlank()) return null;
        if (Instant.now().isBefore(nextSignIn)) return token;
        token = null;
        nextSignIn = Instant.now().plus(SIGN_IN_PAUSE);
        try {
            var form = new LinkedMultiValueMap<String, String>();
            form.add("username", username);
            form.add("password", password);
            Map<String, Object> answer = signInClient.post().uri("/token")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form)
                .retrieve()
                .body(new ParameterizedTypeReference<Map<String, Object>>() {});
            if (answer == null || answer.get("access_token") == null) {
                log.warn("OpenF1 sign-in gave no token");
                return null;
            }
            // The server names the lifetime as text or as a number.
            long seconds = Long.parseLong(String.valueOf(answer.getOrDefault("expires_in", 3600)));
            token = String.valueOf(answer.get("access_token"));
            Instant renewAt = Instant.now().plusSeconds(seconds).minus(EXPIRY_MARGIN);
            if (renewAt.isAfter(nextSignIn)) nextSignIn = renewAt;
        } catch (RuntimeException e) {
            // Only the kind of error: the message could repeat what was sent.
            log.warn("OpenF1 sign-in failed: {}", e.getClass().getSimpleName());
        }
        return token;
    }

    /** The server no longer takes this token: sign in again, but not on every request. */
    private synchronized void forget(String refused) {
        if (!refused.equals(token)) return;
        token = null;
        nextSignIn = Instant.now().plus(SIGN_IN_PAUSE);
    }

    public List<OpenF1MeetingDto> fetchMeetings(int year) {
        var result = restClient.get()
            .uri("/v1/meetings?year={year}", year)
            .retrieve()
            .onStatus(HttpStatusCode::isError, (req, resp) -> { throw new F1ApiException("F1 API error: " + resp.getStatusCode(), null); })
            .body(new ParameterizedTypeReference<List<OpenF1MeetingDto>>() {});
        return result != null ? result : Collections.emptyList();
    }

    public List<OpenF1SessionDto> fetchSessions(int year) {
        var result = restClient.get()
            .uri("/v1/sessions?year={year}", year)
            .retrieve()
            .onStatus(HttpStatusCode::isError, (req, resp) -> { throw new F1ApiException("F1 API error: " + resp.getStatusCode(), null); })
            .body(new ParameterizedTypeReference<List<OpenF1SessionDto>>() {});
        return result != null ? result : Collections.emptyList();
    }

    public List<OpenF1PositionDto> fetchLivePositions(int sessionKey) {
        var result = restClient.get()
            .uri("/v1/position?session_key={key}", sessionKey)
            .retrieve()
            .onStatus(HttpStatusCode::isError, (req, resp) -> { throw new F1ApiException("F1 API error: " + resp.getStatusCode(), null); })
            .body(new ParameterizedTypeReference<List<OpenF1PositionDto>>() {});
        return result != null ? result : Collections.emptyList();
    }

    public List<OpenF1RaceControlDto> fetchRaceControlMessages(int sessionKey) {
        var result = restClient.get()
            .uri("/v1/race_control?session_key={key}", sessionKey)
            .retrieve()
            .onStatus(HttpStatusCode::isError, (req, resp) -> { throw new F1ApiException("F1 API error: " + resp.getStatusCode(), null); })
            .body(new ParameterizedTypeReference<List<OpenF1RaceControlDto>>() {});
        return result != null ? result : Collections.emptyList();
    }

    public List<OpenF1LapDto> fetchLaps(int sessionKey) {
        var result = restClient.get()
            .uri("/v1/laps?session_key={key}", sessionKey)
            .retrieve()
            .onStatus(HttpStatusCode::isError, (req, resp) -> { throw new F1ApiException("F1 API error: " + resp.getStatusCode(), null); })
            .body(new ParameterizedTypeReference<List<OpenF1LapDto>>() {});
        return result != null ? result : Collections.emptyList();
    }
}
