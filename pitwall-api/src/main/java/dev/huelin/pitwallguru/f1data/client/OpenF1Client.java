package dev.huelin.pitwallguru.f1data.client;

import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1LapDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1MeetingDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1PositionDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1RaceControlDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1SessionDto;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.util.Collections;
import java.util.List;

public class OpenF1Client {
    private final RestClient restClient;

    public OpenF1Client(String baseUrl) {
        // Bounded so a hanging upstream cannot pile up poller or request threads.
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3_000);
        factory.setReadTimeout(10_000);
        this.restClient = RestClient.builder().baseUrl(baseUrl).requestFactory(factory).build();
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
