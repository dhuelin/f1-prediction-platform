package dev.huelin.pitwallguru.f1data.client;

import dev.huelin.pitwallguru.f1data.client.F1ApiException;
import com.github.tomakehurst.wiremock.WireMockServer;
import org.junit.jupiter.api.*;
import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static org.assertj.core.api.Assertions.*;

class OpenF1ClientTest {
    static WireMockServer wireMock = new WireMockServer(0);
    OpenF1Client client;

    @BeforeAll static void startWireMock() { wireMock.start(); }
    @AfterAll static void stopWireMock() { wireMock.stop(); }

    @BeforeEach void setUp() {
        wireMock.resetAll();
        client = new OpenF1Client("http://localhost:" + wireMock.port());
    }

    @Test
    void fetchSessions_parsesSessionListCorrectly() {
        wireMock.stubFor(get(urlPathEqualTo("/v1/sessions"))
            .withQueryParam("year", equalTo("2025"))
            .willReturn(aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("""
                    [{"session_key":9158,"session_name":"Race","session_type":"Race",
                      "date_start":"2025-03-16T15:00:00+00:00","year":2025}]
                    """)));

        var sessions = client.fetchSessions(2025);
        assertThat(sessions).hasSize(1);
        assertThat(sessions.get(0).sessionKey()).isEqualTo(9158);
        assertThat(sessions.get(0).sessionType()).isEqualTo("Race");
    }

    @Test
    void fetchSessions_returnsEmptyList_whenNoSessions() {
        wireMock.stubFor(get(urlPathEqualTo("/v1/sessions"))
            .withQueryParam("year", equalTo("2025"))
            .willReturn(aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("[]")));

        var sessions = client.fetchSessions(2025);
        assertThat(sessions).isEmpty();
    }

    @Test
    void fetchSessions_throwsF1ApiException_onServerError() {
        wireMock.stubFor(get(urlPathEqualTo("/v1/sessions"))
            .withQueryParam("year", equalTo("2025"))
            .willReturn(aResponse().withStatus(503)));

        assertThatThrownBy(() -> client.fetchSessions(2025))
            .isInstanceOf(F1ApiException.class);
    }

    @Test
    void fetchLivePositions_parsesPositionsCorrectly() {
        wireMock.stubFor(get(urlPathEqualTo("/v1/position"))
            .withQueryParam("session_key", equalTo("9158"))
            .willReturn(aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("""
                    [{"driver_number":1,"position":3,"date":"2025-03-16T15:05:00.000000+00:00"},
                     {"driver_number":4,"position":1,"date":"2025-03-16T15:05:01.000000+00:00"}]
                    """)));

        var positions = client.fetchLivePositions(9158);
        assertThat(positions).hasSize(2);
        assertThat(positions.get(0).driverNumber()).isEqualTo(1);
        assertThat(positions.get(0).position()).isEqualTo(3);
    }

    @Test
    void withoutAnAccount_sendsNoToken() {
        wireMock.stubFor(get(urlPathEqualTo("/v1/laps")).willReturn(okJson("[]")));
        client.fetchLaps(1);
        wireMock.verify(0, postRequestedFor(urlPathEqualTo("/token")));
        wireMock.verify(getRequestedFor(urlPathEqualTo("/v1/laps")).withoutHeader("Authorization"));
    }

    @Test
    void withAnAccount_signsInOnceAndSendsTheToken() {
        client = new OpenF1Client("http://localhost:" + wireMock.port(), "me@example.com", "p&w");
        wireMock.stubFor(post(urlPathEqualTo("/token"))
            .withFormParam("username", equalTo("me@example.com"))
            .withFormParam("password", equalTo("p&w"))
            .willReturn(okJson("{\"expires_in\":\"3600\",\"access_token\":\"abc\",\"token_type\":\"bearer\"}")));
        wireMock.stubFor(get(urlPathEqualTo("/v1/laps")).willReturn(okJson("[]")));

        client.fetchLaps(1);
        client.fetchLaps(1);

        wireMock.verify(1, postRequestedFor(urlPathEqualTo("/token")));
        wireMock.verify(2, getRequestedFor(urlPathEqualTo("/v1/laps")).withHeader("Authorization", equalTo("Bearer abc")));
    }

    @Test
    void aFailedSignInStillAsksWithoutAToken_andIsNotRepeatedAtOnce() {
        client = new OpenF1Client("http://localhost:" + wireMock.port(), "me@example.com", "wrong");
        wireMock.stubFor(post(urlPathEqualTo("/token")).willReturn(aResponse().withStatus(401)));
        wireMock.stubFor(get(urlPathEqualTo("/v1/laps")).willReturn(okJson("[]")));

        assertThat(client.fetchLaps(1)).isEmpty();
        assertThat(client.fetchLaps(1)).isEmpty();

        wireMock.verify(1, postRequestedFor(urlPathEqualTo("/token")));
        wireMock.verify(getRequestedFor(urlPathEqualTo("/v1/laps")).withoutHeader("Authorization"));
    }

    @Test
    void aRefusedTokenIsNotUsedAgain() {
        client = new OpenF1Client("http://localhost:" + wireMock.port(), "me@example.com", "pw");
        wireMock.stubFor(post(urlPathEqualTo("/token")).willReturn(okJson("{\"expires_in\":3600,\"access_token\":\"old\"}")));
        wireMock.stubFor(get(urlPathEqualTo("/v1/laps")).willReturn(okJson("[]")));
        wireMock.stubFor(get(urlPathEqualTo("/v1/laps")).withHeader("Authorization", equalTo("Bearer old"))
            .willReturn(aResponse().withStatus(401)));

        assertThatThrownBy(() -> client.fetchLaps(1)).isInstanceOf(F1ApiException.class);
        assertThat(client.fetchLaps(1)).isEmpty();
    }
}
