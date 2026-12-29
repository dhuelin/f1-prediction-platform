package dev.huelin.pitwallguru.auth;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import dev.huelin.pitwallguru.auth.repository.EmailVerificationTokenRepository;
import dev.huelin.pitwallguru.auth.repository.PasswordResetTokenRepository;
import dev.huelin.pitwallguru.auth.repository.UserRepository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
// The edge filter (JWT -> X-User-Id) runs in front of the app in production;
// these tests call the controllers as it would, with X-User-Id already set.
// EdgeFilterTest covers the filter itself.
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers
class AuthControllerIntegrationTest {

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired MockMvc mockMvc;
    @Autowired UserRepository userRepository;
    @Autowired PasswordResetTokenRepository passwordResetTokenRepository;
    @Autowired EmailVerificationTokenRepository emailVerificationTokenRepository;

    @MockitoBean
    dev.huelin.pitwallguru.auth.service.GoogleTokenVerifier googleTokenVerifier;

    @MockitoBean
    dev.huelin.pitwallguru.auth.service.AppleTokenVerifier appleTokenVerifier;

    @Test
    void register_withValidRequest_returns201WithTokens() throws Exception {
        mockMvc.perform(post("/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"test@example.com","username":"testuser","password":"securepass123"}
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.accessToken").isNotEmpty())
            .andExpect(jsonPath("$.refreshToken").isNotEmpty());
    }

    @Test
    void register_withDuplicateEmail_returns409() throws Exception {
        String body = """
            {"email":"dupe@example.com","username":"user1","password":"securepass123"}
            """;
        mockMvc.perform(post("/auth/register")
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isCreated());
        mockMvc.perform(post("/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"dupe@example.com","username":"user2","password":"securepass123"}
                    """))
            .andExpect(status().isConflict());
    }

    @Test
    void login_withValidCredentials_returns200WithTokens() throws Exception {
        mockMvc.perform(post("/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"login@example.com","username":"loginuser","password":"securepass123"}
                    """))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"login@example.com","password":"securepass123"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isNotEmpty());
    }

    @Test
    void login_withWrongPassword_returns401() throws Exception {
        mockMvc.perform(post("/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"nobody@example.com","password":"wrongpass"}
                    """))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void refresh_withValidToken_returnsNewAccessToken() throws Exception {
        String response = mockMvc.perform(post("/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"refresh@example.com","username":"refreshuser","password":"securepass123"}
                    """))
            .andReturn().getResponse().getContentAsString();

        tools.jackson.databind.ObjectMapper mapper = new tools.jackson.databind.ObjectMapper();
        String refreshToken = mapper.readTree(response).get("refreshToken").asText();

        mockMvc.perform(post("/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"refreshToken\":\"" + refreshToken + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isNotEmpty());
    }

    @Test
    void forgotPassword_withExistingEmail_returns200() throws Exception {
        mockMvc.perform(post("/auth/register").contentType(MediaType.APPLICATION_JSON)
            .content("{\"email\":\"reset@example.com\",\"username\":\"resetuser\",\"password\":\"securepass123\"}"))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/auth/forgot-password").contentType(MediaType.APPLICATION_JSON)
            .content("{\"email\":\"reset@example.com\"}"))
            .andExpect(status().isOk());
    }

    @Test
    void forgotPassword_withUnknownEmail_stillReturns200() throws Exception {
        mockMvc.perform(post("/auth/forgot-password").contentType(MediaType.APPLICATION_JSON)
            .content("{\"email\":\"unknown-reset@example.com\"}"))
            .andExpect(status().isOk());
    }

    @Test
    void resetPassword_withValidToken_updatesPassword() throws Exception {
        // Register user
        mockMvc.perform(post("/auth/register").contentType(MediaType.APPLICATION_JSON)
            .content("{\"email\":\"pwreset@example.com\",\"username\":\"pwresetuser\",\"password\":\"oldpassword1\"}"))
            .andExpect(status().isCreated());

        // Insert a known reset token directly into DB (known raw value → known hash)
        String rawToken = "valid-reset-token-for-test-abc123";
        String tokenHash = sha256Hex(rawToken);
        dev.huelin.pitwallguru.auth.model.User user = userRepository.findByEmail("pwreset@example.com").orElseThrow();
        dev.huelin.pitwallguru.auth.model.PasswordResetToken resetToken = new dev.huelin.pitwallguru.auth.model.PasswordResetToken();
        resetToken.setUser(user);
        resetToken.setTokenHash(tokenHash);
        resetToken.setExpiresAt(java.time.Instant.now().plusSeconds(900));
        passwordResetTokenRepository.save(resetToken);

        // Call reset-password with the known raw token
        mockMvc.perform(post("/auth/reset-password").contentType(MediaType.APPLICATION_JSON)
            .content("{\"token\":\"" + rawToken + "\",\"newPassword\":\"newpassword1\"}"))
            .andExpect(status().isOk());

        // Verify token is now marked used
        dev.huelin.pitwallguru.auth.model.PasswordResetToken used =
            passwordResetTokenRepository.findByTokenHash(tokenHash).orElseThrow();
        assertThat(used.isUsed()).isTrue();

        // Verify new password works (login succeeds)
        mockMvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
            .content("{\"email\":\"pwreset@example.com\",\"password\":\"newpassword1\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isNotEmpty());
    }

    @Test
    void resetPassword_withExpiredToken_returns401() throws Exception {
        // Create a user directly in DB
        dev.huelin.pitwallguru.auth.model.User u = new dev.huelin.pitwallguru.auth.model.User();
        u.setEmail("pwreset2@example.com");
        u.setUsername("pwreset2user");
        u.setPasswordHash("x");
        dev.huelin.pitwallguru.auth.model.User savedUser = userRepository.save(u);

        String rawToken = "expired-test-token-123";
        String tokenHash = sha256Hex(rawToken);

        dev.huelin.pitwallguru.auth.model.PasswordResetToken expired = new dev.huelin.pitwallguru.auth.model.PasswordResetToken();
        expired.setUser(savedUser);
        expired.setTokenHash(tokenHash);
        expired.setExpiresAt(java.time.Instant.now().minusSeconds(1));
        passwordResetTokenRepository.save(expired);

        mockMvc.perform(post("/auth/reset-password").contentType(MediaType.APPLICATION_JSON)
            .content("{\"token\":\"" + rawToken + "\",\"newPassword\":\"newpassword1\"}"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void emailsAreCaseInsensitive() throws Exception {
        mockMvc.perform(post("/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"casey@example.com","username":"casey","password":"securepass123"}
                    """))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"Casey@Example.com","username":"casey2","password":"securepass123"}
                    """))
            .andExpect(status().isConflict());

        mockMvc.perform(post("/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"CASEY@example.com","password":"securepass123"}
                    """))
            .andExpect(status().isOk());
    }

    @Test
    void googleOAuth_newUser_returns200WithTokens() throws Exception {
        var claims = new dev.huelin.pitwallguru.auth.service.GoogleTokenVerifier.GoogleClaims(
            "google-sub-123", "googleuser@example.com", "Google User", true);
        Mockito.when(googleTokenVerifier.verify("fake-google-token")).thenReturn(claims);

        mockMvc.perform(post("/auth/oauth/google/callback")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"idToken\":\"fake-google-token\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isNotEmpty());
    }

    @Test
    void googleOAuth_existingUser_linksAccountAndReturnsTokens() throws Exception {
        // First login creates the user
        var claims = new dev.huelin.pitwallguru.auth.service.GoogleTokenVerifier.GoogleClaims(
            "google-sub-456", "linkedgoogle@example.com", "Linked User", true);
        Mockito.when(googleTokenVerifier.verify("fake-google-token-2")).thenReturn(claims);

        mockMvc.perform(post("/auth/oauth/google/callback")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"idToken\":\"fake-google-token-2\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isNotEmpty());

        // Second login with same subject returns tokens (existing oauth account)
        Mockito.when(googleTokenVerifier.verify("fake-google-token-3")).thenReturn(claims);
        mockMvc.perform(post("/auth/oauth/google/callback")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"idToken\":\"fake-google-token-3\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isNotEmpty());
    }

    @Test
    void googleOAuth_unverifiedEmail_returns401() throws Exception {
        var claims = new dev.huelin.pitwallguru.auth.service.GoogleTokenVerifier.GoogleClaims(
            "google-sub-unverified", "unverified@example.com", "Unverified", false);
        Mockito.when(googleTokenVerifier.verify("fake-google-unverified")).thenReturn(claims);

        mockMvc.perform(post("/auth/oauth/google/callback")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"idToken\":\"fake-google-unverified\"}"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void googleOAuth_existingUnverifiedPasswordAccount_isNotLinked() throws Exception {
        mockMvc.perform(post("/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"prehijack@example.com","username":"prehijack","password":"securepass123"}
                    """))
            .andExpect(status().isCreated());
        var claims = new dev.huelin.pitwallguru.auth.service.GoogleTokenVerifier.GoogleClaims(
            "google-sub-victim", "prehijack@example.com", "Victim", true);
        Mockito.when(googleTokenVerifier.verify("fake-google-victim")).thenReturn(claims);

        mockMvc.perform(post("/auth/oauth/google/callback")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"idToken\":\"fake-google-victim\"}"))
            .andExpect(status().isConflict());
    }

    @Test
    void appleOAuth_newUser_returns200WithTokens() throws Exception {
        var claims = new dev.huelin.pitwallguru.auth.service.AppleTokenVerifier.AppleClaims(
            "apple-sub-789", "appleuser@privaterelay.appleid.com", "Apple User", true);
        Mockito.when(appleTokenVerifier.verify("fake-apple-token")).thenReturn(claims);

        mockMvc.perform(post("/auth/oauth/apple/callback")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"idToken\":\"fake-apple-token\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isNotEmpty());
    }

    @Test
    void appleOAuth_repeatLogin_nullEmail_returns200() throws Exception {
        // First login — email and name provided
        var firstClaims = new dev.huelin.pitwallguru.auth.service.AppleTokenVerifier.AppleClaims(
            "apple-repeat-sub-001", "applerepeat@privaterelay.appleid.com", "Apple Repeat", true);
        org.mockito.Mockito.when(appleTokenVerifier.verify("fake-apple-first")).thenReturn(firstClaims);

        mockMvc.perform(post("/auth/oauth/apple/callback")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"idToken\":\"fake-apple-first\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isNotEmpty());

        // Repeat login — email and name are null (Apple behaviour after first login)
        var repeatClaims = new dev.huelin.pitwallguru.auth.service.AppleTokenVerifier.AppleClaims(
            "apple-repeat-sub-001", null, null, true);
        org.mockito.Mockito.when(appleTokenVerifier.verify("fake-apple-repeat")).thenReturn(repeatClaims);

        mockMvc.perform(post("/auth/oauth/apple/callback")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"idToken\":\"fake-apple-repeat\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.accessToken").isNotEmpty());
    }

    // ── Email Verification ─────────────────────────────────────────────────────

    @Test
    void register_createsEmailVerificationToken() throws Exception {
        mockMvc.perform(post("/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"evtest@example.com","username":"evuser","password":"securepass123"}
                    """))
            .andExpect(status().isCreated());

        dev.huelin.pitwallguru.auth.model.User user = userRepository.findByEmail("evtest@example.com").orElseThrow();
        assertThat(user.isEmailVerified()).isFalse();
        // A verification token must exist for this user
        assertThat(emailVerificationTokenRepository.findAll())
            .anyMatch(t -> t.getUser().getId().equals(user.getId()) && !t.isUsed());
    }

    @Test
    void verifyEmail_withValidToken_marksUserVerified() throws Exception {
        mockMvc.perform(post("/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"evverify@example.com","username":"evverifyuser","password":"securepass123"}
                    """))
            .andExpect(status().isCreated());

        dev.huelin.pitwallguru.auth.model.User user = userRepository.findByEmail("evverify@example.com").orElseThrow();

        // Insert known verification token
        String rawToken = "known-verification-token-abc";
        String hash = sha256Hex(rawToken);
        dev.huelin.pitwallguru.auth.model.EmailVerificationToken tok = new dev.huelin.pitwallguru.auth.model.EmailVerificationToken();
        tok.setUser(user);
        tok.setTokenHash(hash);
        tok.setExpiresAt(java.time.Instant.now().plusSeconds(86_400));
        emailVerificationTokenRepository.save(tok);

        mockMvc.perform(get("/auth/verify-email").param("token", rawToken))
            .andExpect(status().isOk());

        dev.huelin.pitwallguru.auth.model.User verified = userRepository.findByEmail("evverify@example.com").orElseThrow();
        assertThat(verified.isEmailVerified()).isTrue();
    }

    @Test
    void verifyEmail_withExpiredToken_returns401() throws Exception {
        dev.huelin.pitwallguru.auth.model.User u = new dev.huelin.pitwallguru.auth.model.User();
        u.setEmail("evexpired@example.com");
        u.setUsername("evexpireduser");
        u.setPasswordHash("x");
        userRepository.save(u);

        String rawToken = "expired-verification-token";
        dev.huelin.pitwallguru.auth.model.EmailVerificationToken tok = new dev.huelin.pitwallguru.auth.model.EmailVerificationToken();
        tok.setUser(u);
        tok.setTokenHash(sha256Hex(rawToken));
        tok.setExpiresAt(java.time.Instant.now().minusSeconds(1));
        emailVerificationTokenRepository.save(tok);

        mockMvc.perform(get("/auth/verify-email").param("token", rawToken))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void verifyEmail_withUnknownToken_returns401() throws Exception {
        mockMvc.perform(get("/auth/verify-email").param("token", "no-such-token"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void resendVerification_forUnverifiedUser_returns200() throws Exception {
        mockMvc.perform(post("/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"evresend@example.com","username":"evresenduser","password":"securepass123"}
                    """))
            .andExpect(status().isCreated());

        mockMvc.perform(post("/auth/resend-verification").param("email", "evresend@example.com"))
            .andExpect(status().isOk());
    }

    @Test
    void resendVerification_forUnknownEmail_stillReturns200() throws Exception {
        mockMvc.perform(post("/auth/resend-verification").param("email", "nobody@example.com"))
            .andExpect(status().isOk());
    }

    private String sha256Hex(String input) throws Exception {
        var digest = java.security.MessageDigest.getInstance("SHA-256");
        byte[] hash = digest.digest(input.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        var sb = new StringBuilder();
        for (byte b : hash) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    @Test
    void login_isThrottledPerAccountAfterTenAttempts() throws Exception {
        String body = "{\"email\":\"throttle@example.com\",\"password\":\"wrong-password\"}";
        for (int i = 0; i < 10; i++) {
            mockMvc.perform(post("/auth/login").header("X-Real-IP", "203.0.113.9")
                .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isUnauthorized());
        }
        mockMvc.perform(post("/auth/login").header("X-Real-IP", "203.0.113.9")
            .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.message").value("Too many attempts. Try again in a minute."));
        // The account's owner, at another address, can still sign in.
        mockMvc.perform(post("/auth/login").header("X-Real-IP", "198.51.100.7")
            .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isUnauthorized());
    }

    @Test
    void register_withPasswordOver72Bytes_returns400() throws Exception {
        mockMvc.perform(post("/auth/register").contentType(MediaType.APPLICATION_JSON)
            .content("{\"email\":\"long@example.com\",\"username\":\"longpass\",\"password\":\"" + "a".repeat(73) + "\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").isNotEmpty());
    }
}
