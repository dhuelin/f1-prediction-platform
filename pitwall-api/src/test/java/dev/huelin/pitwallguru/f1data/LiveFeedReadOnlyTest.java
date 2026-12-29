package dev.huelin.pitwallguru.f1data;

import dev.huelin.pitwallguru.f1data.dto.LivePositionEventDto;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.MediaType;
import org.springframework.messaging.converter.SimpleMessageConverter;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.client.RestClient;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.lang.reflect.Type;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;

/** A signed-in client can listen to the live feed but not publish to it. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class LiveFeedReadOnlyTest {

    private static final String TOPIC = "/topic/live/race/2026-05";

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @LocalServerPort int port;
    @Autowired SimpMessagingTemplate server;

    @Test
    void clientMessagesNeverReachOtherSubscribers() throws Exception {
        String token = (String) RestClient.create("http://localhost:" + port).post().uri("/auth/register")
            .contentType(MediaType.APPLICATION_JSON)
            .body("{\"email\":\"feed@example.com\",\"username\":\"feedfan\",\"password\":\"securepass123\"}")
            .retrieve().body(Map.class).get("accessToken");
        StompSession listener = connect(token);
        StompSession sender = connect(token);
        BlockingQueue<String> received = new LinkedBlockingQueue<>();
        listener.subscribe(TOPIC, new StompFrameHandler() {
            @Override public Type getPayloadType(StompHeaders headers) { return byte[].class; }
            @Override public void handleFrame(StompHeaders headers, Object payload) { received.add(new String((byte[]) payload, UTF_8)); }
        });

        var event = new LivePositionEventDto(9, "2026-05", Instant.parse("2026-05-01T12:00:00Z"),
            List.of(new LivePositionEventDto.DriverPositionDto(1, "VER", 2)));
        // The subscription is set up asynchronously: repeat the server's own message until it arrives.
        String first = null;
        for (int i = 0; i < 50 && first == null; i++) {
            server.convertAndSend(TOPIC, event);
            first = received.poll(200, TimeUnit.MILLISECONDS);
        }
        // The apps in the stores read exactly this.
        assertThat(first).isEqualTo("""
            {"sessionKey":9,"raceId":"2026-05","timestamp":"2026-05-01T12:00:00Z","positions":[{"driverNumber":1,"driverCode":"VER","position":2}]}""");

        sender.send(TOPIC, "forged".getBytes(UTF_8));
        TimeUnit.SECONDS.sleep(1);
        assertThat(received).doesNotContain("forged");
    }

    private StompSession connect(String token) throws Exception {
        WebSocketStompClient client = new WebSocketStompClient(new StandardWebSocketClient());
        client.setMessageConverter(new SimpleMessageConverter());
        return client.connectAsync("ws://localhost:" + port + "/ws?token=" + token, new StompSessionHandlerAdapter() {})
            .get(10, TimeUnit.SECONDS);
    }
}
