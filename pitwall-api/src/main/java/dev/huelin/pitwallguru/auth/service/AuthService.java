package dev.huelin.pitwallguru.auth.service;

import dev.huelin.pitwallguru.auth.dto.AuthResponse;
import dev.huelin.pitwallguru.auth.dto.ForgotPasswordRequest;
import dev.huelin.pitwallguru.auth.dto.LoginRequest;
import dev.huelin.pitwallguru.auth.dto.RefreshRequest;
import dev.huelin.pitwallguru.auth.dto.RegisterRequest;
import dev.huelin.pitwallguru.auth.dto.ResetPasswordRequest;
import dev.huelin.pitwallguru.auth.dto.UserProfileResponse;
import dev.huelin.pitwallguru.auth.exception.EmailAlreadyExistsException;
import dev.huelin.pitwallguru.auth.exception.InvalidCredentialsException;
import dev.huelin.pitwallguru.auth.exception.InvalidTokenException;
import dev.huelin.pitwallguru.auth.exception.UsernameAlreadyExistsException;
import dev.huelin.pitwallguru.auth.model.EmailVerificationToken;
import dev.huelin.pitwallguru.auth.model.OAuthAccount;
import dev.huelin.pitwallguru.auth.model.PasswordResetToken;
import dev.huelin.pitwallguru.auth.model.RefreshToken;
import dev.huelin.pitwallguru.auth.model.User;
import dev.huelin.pitwallguru.auth.repository.EmailVerificationTokenRepository;
import dev.huelin.pitwallguru.auth.repository.OAuthAccountRepository;
import dev.huelin.pitwallguru.auth.repository.PasswordResetTokenRepository;
import dev.huelin.pitwallguru.auth.repository.RefreshTokenRepository;
import dev.huelin.pitwallguru.auth.repository.UserRepository;
import dev.huelin.pitwallguru.names.NameFilter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class AuthService {
    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    /** A replaced refresh token still works this long: two tabs can use the same one at once. */
    private static final Duration REPLACED_GRACE = Duration.ofSeconds(60);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    /** Hash of a random string: what a sign-in without a matching account is checked against. */
    private final String noPasswordHash;
    private final JwtService jwtService;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordResetTokenRepository passwordResetTokenRepository;
    private final EmailVerificationTokenRepository emailVerificationTokenRepository;
    private final OAuthAccountRepository oauthAccountRepository;
    private final long accessTokenExpiry;
    private final long refreshTokenExpiry;
    /**
     * Whether to write email-verification and password-reset tokens to the log.
     *
     * These are single-use credentials: a password-reset token in a log file is an
     * account-takeover path for anyone who can read logs or a log aggregator. They
     * were logged because no mailer is wired up, so reading the log was the only way
     * to complete those flows. That is a development affordance, not a production
     * one, so it now defaults to off and must be switched on explicitly.
     *
     * Consequence worth knowing: with this off and no mailer, email verification and
     * password reset cannot be completed in production. Delivering them needs an
     * actual email sender.
     */
    private final boolean logDeliveryTokens;
    private final org.springframework.context.ApplicationEventPublisher events;
    private final AuthMailer mailer;

    public AuthService(
        UserRepository userRepository,
        PasswordEncoder passwordEncoder,
        JwtService jwtService,
        RefreshTokenRepository refreshTokenRepository,
        PasswordResetTokenRepository passwordResetTokenRepository,
        EmailVerificationTokenRepository emailVerificationTokenRepository,
        OAuthAccountRepository oauthAccountRepository,
        @Value("${jwt.access-token-expiry}") long accessTokenExpiry,
        @Value("${jwt.refresh-token-expiry}") long refreshTokenExpiry,
        @Value("${auth.log-delivery-tokens:false}") boolean logDeliveryTokens,
        org.springframework.context.ApplicationEventPublisher events,
        AuthMailer mailer
    ) {
        this.events = events;
        this.mailer = mailer;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.noPasswordHash = passwordEncoder.encode(UUID.randomUUID().toString());
        this.jwtService = jwtService;
        this.refreshTokenRepository = refreshTokenRepository;
        this.passwordResetTokenRepository = passwordResetTokenRepository;
        this.emailVerificationTokenRepository = emailVerificationTokenRepository;
        this.oauthAccountRepository = oauthAccountRepository;
        this.accessTokenExpiry = accessTokenExpiry;
        this.refreshTokenExpiry = refreshTokenExpiry;
        this.logDeliveryTokens = logDeliveryTokens;
    }

    @Transactional
    // #161 — Get current user profile by ID (ID set by the edge filter from the JWT)
    public Optional<UserProfileResponse> getProfile(UUID userId) {
        return userRepository.findById(userId)
            .map(this::profile);
    }

    /** #177 — change the display name (username). Same uniqueness rule as registration. */
    @Transactional
    public UserProfileResponse updateProfile(UUID userId, dev.huelin.pitwallguru.auth.dto.UpdateProfileRequest request) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new java.util.NoSuchElementException("User not found"));
        String username = request.username();
        // An older name stays valid when it is saved again unchanged.
        if (!username.equals(user.getUsername())) NameFilter.check(username);
        if (!username.equals(user.getUsername()) && userRepository.existsByUsername(username)) {
            throw new UsernameAlreadyExistsException(username);
        }
        user.setUsername(username);
        user.setUsernameChosen(true);
        user.setUpdatedAt(java.time.Instant.now());
        userRepository.save(user);
        return profile(user);
    }

    private UserProfileResponse profile(User u) {
        return new UserProfileResponse(u.getId(), u.getEmail(), u.getUsername(), u.isUsernameChosen(),
                                       u.isEmailVerified(), !u.isEmailVerified() && mailer.isConfigured(),
                                       !oauthAccountRepository.findByUserIdAndProvider(
                                           u.getId(), OAuthAccount.OAuthProvider.APPLE).isEmpty(),
                                       u.getCreatedAt());
    }

    /**
     * #177 — delete the account and all personal data. Other domains erase their rows
     * in UserDeletedEvent listeners that run in this transaction; auth tokens and OAuth
     * links go with the user row via ON DELETE CASCADE.
     *
     * @return the Apple ids the account was linked to, for the caller to end that link
     *         at Apple once the deletion is committed (#386)
     */
    @Transactional
    public Set<String> deleteAccount(UUID userId) {
        if (!userRepository.existsById(userId)) {
            throw new java.util.NoSuchElementException("User not found");
        }
        Set<String> appleSubjects = oauthAccountRepository
            .findByUserIdAndProvider(userId, OAuthAccount.OAuthProvider.APPLE).stream()
            .map(OAuthAccount::getProviderSubject)
            .collect(Collectors.toSet());
        events.publishEvent(new dev.huelin.pitwallguru.auth.api.UserDeletedEvent(userId));
        userRepository.deleteById(userId);
        log.info("Deleted account {}", userId);
        return appleSubjects;
    }

    public AuthResponse register(RegisterRequest request) {
        NameFilter.check(request.username());
        if (userRepository.existsByEmail(request.email())) {
            throw new EmailAlreadyExistsException(request.email());
        }
        if (userRepository.existsByUsername(request.username())) {
            throw new UsernameAlreadyExistsException(request.username());
        }
        User user = new User();
        user.setEmail(request.email());
        user.setUsername(request.username());
        user.setPasswordHash(encodePassword(request.password()));
        User saved = userRepository.save(user);
        events.publishEvent(new dev.huelin.pitwallguru.auth.api.UserRegisteredEvent(saved.getId()));

        String rawVerification = generateAndPersistEmailVerificationToken(saved);
        mailer.sendEmailVerification(saved.getEmail(), rawVerification);
        if (logDeliveryTokens) {
            log.info("Email verification token for user {}: {}", saved.getId(), rawVerification);
        } else {
            log.info("Email verification token issued for user {}", saved.getId());
        }

        String rawRefresh = generateRawRefreshToken();
        persistRefreshToken(saved, rawRefresh);
        return new AuthResponse(jwtService.generateAccessToken(saved), rawRefresh, accessTokenExpiry);
    }

    @Transactional
    public AuthResponse login(LoginRequest request) {
        User user = userRepository.findByEmail(request.email()).orElse(null);
        // Hash even when there is no such account, or one without a password (Google,
        // Apple), so the response time doesn't tell which emails are registered.
        String hash = user != null && user.getPasswordHash() != null ? user.getPasswordHash() : noPasswordHash;
        boolean matches = passwordEncoder.matches(request.password(), hash);
        if (!matches || user == null || user.getPasswordHash() == null) {
            throw new InvalidCredentialsException();
        }
        String rawRefresh = generateRawRefreshToken();
        persistRefreshToken(user, rawRefresh);
        return new AuthResponse(jwtService.generateAccessToken(user), rawRefresh, accessTokenExpiry);
    }

    @Transactional
    public AuthResponse refresh(RefreshRequest request) {
        String tokenHash = hashToken(request.refreshToken());
        RefreshToken stored = refreshTokenRepository.findByTokenHash(tokenHash)
            .orElseThrow(InvalidTokenException::new);
        Instant now = Instant.now();
        boolean justReplaced = stored.getReplacedAt() != null && stored.getReplacedAt().isAfter(now.minus(REPLACED_GRACE));
        if ((stored.isRevoked() && !justReplaced) || stored.getExpiresAt().isBefore(now)) {
            throw new InvalidTokenException();
        }
        if (!stored.isRevoked()) {
            stored.setRevoked(true);
            stored.setReplacedAt(now);
            refreshTokenRepository.save(stored);
        }

        User user = stored.getUser();
        String newRefreshRaw = generateRawRefreshToken();
        persistRefreshToken(user, newRefreshRaw);
        return new AuthResponse(jwtService.generateAccessToken(user), newRefreshRaw, accessTokenExpiry);
    }

    /**
     * Revokes a refresh token so a signed-out session cannot be resumed.
     *
     * The web client called POST /auth/logout from the start, but no such endpoint
     * existed — the request 404'd inside a try/finally that cleared local storage
     * anyway, so "logging out" left the refresh token valid server-side for its
     * full 30 days.
     *
     * Deliberately silent about unknown tokens: logout is not an oracle for which
     * refresh tokens exist, and a client clearing stale credentials should get a
     * success either way. Safe to call twice.
     */
    @Transactional
    public void logout(String refreshToken) {
        if (refreshToken == null || refreshToken.isBlank()) return;
        refreshTokenRepository.findByTokenHash(hashToken(refreshToken))
            .ifPresent(stored -> {
                stored.setRevoked(true);
                refreshTokenRepository.save(stored);
                // Nor by the token this one replaced a moment ago.
                refreshTokenRepository.endGrace(stored.getUser().getId());
            });
    }

    @Transactional
    public AuthResponse issueTokens(User user) {
        String rawRefresh = generateRawRefreshToken();
        persistRefreshToken(user, rawRefresh);
        return new AuthResponse(jwtService.generateAccessToken(user), rawRefresh, accessTokenExpiry);
    }

    private String generateRawRefreshToken() {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    /** One session per device: earlier ones stay, only their leftovers go (#371). */
    private void persistRefreshToken(User user, String rawRefreshToken) {
        Instant now = Instant.now();
        refreshTokenRepository.deleteUnusable(user.getId(), now, now.minus(REPLACED_GRACE));
        RefreshToken token = new RefreshToken();
        token.setUser(user);
        token.setTokenHash(hashToken(rawRefreshToken));
        token.setExpiresAt(Instant.now().plusSeconds(refreshTokenExpiry));
        refreshTokenRepository.save(token);
    }

    @Transactional
    public void forgotPassword(ForgotPasswordRequest request) {
        userRepository.findByEmail(request.email()).ifPresent(user -> {
            passwordResetTokenRepository.deleteAllByUserId(user.getId());  // invalidate prior tokens
            String rawToken = UUID.randomUUID().toString();
            PasswordResetToken token = new PasswordResetToken();
            token.setUser(user);
            token.setTokenHash(hashToken(rawToken));
            token.setExpiresAt(Instant.now().plusSeconds(900));
            passwordResetTokenRepository.save(token);
            mailer.sendPasswordReset(user.getEmail(), rawToken);
            if (logDeliveryTokens) {
                log.debug("Password reset token for user id {}: {}", user.getId(), rawToken);
            } else {
                log.debug("Password reset token issued for user id {}", user.getId());
            }
        });
    }

    @Transactional
    public void resetPassword(ResetPasswordRequest request) {
        String hash = hashToken(request.token());
        PasswordResetToken token = passwordResetTokenRepository.findByTokenHash(hash)
            .orElseThrow(InvalidTokenException::new);
        if (token.isUsed() || token.getExpiresAt().isBefore(Instant.now())) {
            throw new InvalidTokenException();
        }
        token.setUsed(true);
        passwordResetTokenRepository.save(token);
        User user = token.getUser();
        user.setPasswordHash(encodePassword(request.newPassword()));
        userRepository.save(user);
        // A reset usually means the old password leaked: end every existing session.
        refreshTokenRepository.deleteAllByUserId(user.getId());
    }

    @Transactional
    public void verifyEmail(String rawToken) {
        String hash = hashToken(rawToken);
        EmailVerificationToken token = emailVerificationTokenRepository.findByTokenHash(hash)
            .orElseThrow(InvalidTokenException::new);
        if (token.isUsed() || token.getExpiresAt().isBefore(Instant.now())) {
            throw new InvalidTokenException();
        }
        token.setUsed(true);
        emailVerificationTokenRepository.save(token);
        User user = token.getUser();
        user.setEmailVerified(true);
        userRepository.save(user);
        log.info("Email verified for user {}", user.getId());
    }

    @Transactional
    public void resendVerification(String email) {
        userRepository.findByEmail(email).ifPresent(user -> {
            // Within the mailer's pause no new mail goes out, so the link sent before must keep working.
            if (user.isEmailVerified() || mailer.isCoolingDown(user.getEmail())) return;
            emailVerificationTokenRepository.deleteAllByUserId(user.getId());
            String rawToken = generateAndPersistEmailVerificationToken(user);
            mailer.sendEmailVerification(user.getEmail(), rawToken);
            if (logDeliveryTokens) {
                log.info("Resent email verification token for user {}: {}", user.getId(), rawToken);
            } else {
                log.info("Resent email verification token for user {}", user.getId());
            }
        });
    }

    private String generateAndPersistEmailVerificationToken(User user) {
        String rawToken = UUID.randomUUID().toString();
        EmailVerificationToken token = new EmailVerificationToken();
        token.setUser(user);
        token.setTokenHash(hashToken(rawToken));
        token.setExpiresAt(Instant.now().plusSeconds(86_400)); // 24h
        emailVerificationTokenRepository.save(token);
        return rawToken;
    }

    /** BCrypt reads 72 bytes; refuse more instead of silently ignoring the rest. */
    private String encodePassword(String password) {
        if (password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password is too long: use at most 72 characters.");
        }
        return passwordEncoder.encode(password);
    }

    private String hashToken(String raw) {
        try {
            var digest = java.security.MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(raw.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            var sb = new StringBuilder();
            for (byte b : hash) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }
}
