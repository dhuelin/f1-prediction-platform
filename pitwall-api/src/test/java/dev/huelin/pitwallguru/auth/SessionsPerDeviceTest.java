package dev.huelin.pitwallguru.auth;

import dev.huelin.pitwallguru.auth.dto.AuthResponse;
import dev.huelin.pitwallguru.auth.dto.LoginRequest;
import dev.huelin.pitwallguru.auth.dto.RefreshRequest;
import dev.huelin.pitwallguru.auth.dto.RegisterRequest;
import dev.huelin.pitwallguru.auth.exception.InvalidTokenException;
import dev.huelin.pitwallguru.auth.service.AuthService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** One player, several devices and tabs (#371). */
@SpringBootTest
@Testcontainers
class SessionsPerDeviceTest {

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void overrideDataSourceProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    private static final String PASSWORD = "a long password";

    @Autowired AuthService auth;
    @Autowired JdbcTemplate jdbc;

    private AuthResponse phone;

    @BeforeEach
    void signUp() {
        jdbc.update("DELETE FROM users");
        phone = auth.register(new RegisterRequest("player@example.com", "player", PASSWORD));
    }

    private AuthResponse signIn() {
        return auth.login(new LoginRequest("player@example.com", PASSWORD));
    }

    private AuthResponse refresh(AuthResponse session) {
        return auth.refresh(new RefreshRequest(session.refreshToken()));
    }

    private void assertEnded(AuthResponse session) {
        assertThatThrownBy(() -> refresh(session)).isInstanceOf(InvalidTokenException.class);
    }

    @Test
    void signingInElsewhereKeepsTheFirstDeviceSignedIn() {
        AuthResponse web = signIn();
        assertThat(refresh(phone).accessToken()).isNotBlank();
        assertThat(refresh(web).accessToken()).isNotBlank();
    }

    @Test
    void aSecondTabMayUseTheTokenTheFirstJustReplaced_butNotLater() {
        AuthResponse firstTab = refresh(phone);
        AuthResponse secondTab = refresh(phone);
        assertThat(refresh(firstTab).accessToken()).isNotBlank();
        assertThat(refresh(secondTab).accessToken()).isNotBlank();

        jdbc.update("UPDATE refresh_tokens SET replaced_at = replaced_at - INTERVAL '2 minutes'");
        assertEnded(phone);
    }

    @Test
    void signingOutEndsThatDeviceOnly_includingTheTokenBefore() {
        AuthResponse web = signIn();
        AuthResponse refreshed = refresh(phone);

        auth.logout(refreshed.refreshToken());

        assertEnded(refreshed);
        assertEnded(phone);
        assertThat(refresh(web).accessToken()).isNotBlank();
    }

    @Test
    void usedUpTokensAreRemoved() {
        AuthResponse session = phone;
        for (int i = 0; i < 5; i++) {
            session = refresh(session);
            jdbc.update("UPDATE refresh_tokens SET replaced_at = replaced_at - INTERVAL '2 minutes'");
        }
        // The current one and the one it replaced.
        assertThat(jdbc.queryForObject("SELECT count(*) FROM refresh_tokens", Integer.class)).isLessThanOrEqualTo(2);
    }
}
