package dev.huelin.pitwallguru.auth.controller;

import dev.huelin.pitwallguru.auth.dto.AuthResponse;
import dev.huelin.pitwallguru.auth.dto.DeleteAccountRequest;
import dev.huelin.pitwallguru.auth.dto.ForgotPasswordRequest;
import dev.huelin.pitwallguru.auth.dto.LoginRequest;
import dev.huelin.pitwallguru.auth.dto.OAuthCallbackRequest;
import dev.huelin.pitwallguru.auth.dto.RefreshRequest;
import dev.huelin.pitwallguru.auth.dto.RegisterRequest;
import dev.huelin.pitwallguru.auth.dto.ResetPasswordRequest;
import dev.huelin.pitwallguru.auth.dto.UserProfileResponse;
import dev.huelin.pitwallguru.auth.exception.InvalidTokenException;
import dev.huelin.pitwallguru.auth.model.OAuthAccount;
import dev.huelin.pitwallguru.auth.service.AppleRevoker;
import dev.huelin.pitwallguru.auth.service.AppleTokenVerifier;
import dev.huelin.pitwallguru.auth.service.AuthService;
import dev.huelin.pitwallguru.auth.service.GoogleTokenVerifier;
import dev.huelin.pitwallguru.auth.service.LoginThrottle;
import dev.huelin.pitwallguru.auth.service.OAuth2Service;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/auth")
public class AuthController {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(AuthController.class);
    private final AuthService authService;
    private final GoogleTokenVerifier googleTokenVerifier;
    private final AppleTokenVerifier appleTokenVerifier;
    private final AppleRevoker appleRevoker;
    private final OAuth2Service oauth2Service;
    private final LoginThrottle loginThrottle;

    public AuthController(AuthService authService,
                          GoogleTokenVerifier googleTokenVerifier,
                          AppleTokenVerifier appleTokenVerifier,
                          AppleRevoker appleRevoker,
                          OAuth2Service oauth2Service,
                          LoginThrottle loginThrottle) {
        this.loginThrottle = loginThrottle;
        this.authService = authService;
        this.googleTokenVerifier = googleTokenVerifier;
        this.appleTokenVerifier = appleTokenVerifier;
        this.appleRevoker = appleRevoker;
        this.oauth2Service = oauth2Service;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponse register(@Valid @RequestBody RegisterRequest request) {
        return authService.register(request);
    }

    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest request, HttpServletRequest http) {
        // nginx overwrites X-Real-IP with the client address it determined itself.
        String realIp = http.getHeader("X-Real-IP");
        if (!loginThrottle.allow(request.email(), realIp != null ? realIp : http.getRemoteAddr())) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many attempts. Try again in a minute.");
        }
        return authService.login(request);
    }

    // Revoke the refresh token for a signed-out session.
    // The body is optional so a client that sends none still gets a 204 rather
    // than a validation error; it simply has nothing to revoke.
    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(@RequestBody(required = false) RefreshRequest request) {
        authService.logout(request == null ? null : request.refreshToken());
    }

    @PostMapping("/refresh")
    public AuthResponse refresh(@Valid @RequestBody RefreshRequest request) {
        return authService.refresh(request);
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<Void> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        authService.forgotPassword(request);
        return ResponseEntity.ok().build();
    }

    @PostMapping("/reset-password")
    public ResponseEntity<Void> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        authService.resetPassword(request);
        return ResponseEntity.ok().build();
    }

    @GetMapping("/verify-email")
    public ResponseEntity<Void> verifyEmail(@RequestParam String token) {
        authService.verifyEmail(token);
        return ResponseEntity.ok().build();
    }

    @PostMapping("/resend-verification")
    public ResponseEntity<Void> resendVerification(@RequestParam String email) {
        authService.resendVerification(email);
        return ResponseEntity.ok().build();
    }

    // #161 — Current user profile (edge filter sets X-User-Id from the validated JWT)
    @GetMapping("/me")
    public ResponseEntity<UserProfileResponse> me(@RequestHeader("X-User-Id") UUID userId) {
        return authService.getProfile(userId)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    // #177 — change display name
    @PatchMapping("/profile")
    public UserProfileResponse updateProfile(
            @RequestHeader("X-User-Id") UUID userId,
            @Valid @RequestBody dev.huelin.pitwallguru.auth.dto.UpdateProfileRequest request) {
        return authService.updateProfile(userId, request);
    }

    // #177 — delete account and all personal data (store requirement)
    @DeleteMapping("/me")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteAccount(@RequestHeader("X-User-Id") UUID userId,
                              @Valid @RequestBody(required = false) DeleteAccountRequest request) {
        Set<String> appleSubjects = authService.deleteAccount(userId);
        // After the deletion is committed: trouble at Apple must never keep an account alive.
        if (request != null && !appleSubjects.isEmpty()) {
            appleRevoker.revoke(request.appleAuthorizationCode(), appleSubjects);
        }
    }

    @PostMapping("/oauth/google/callback")
    public AuthResponse googleCallback(@Valid @RequestBody OAuthCallbackRequest request) throws Exception {
        GoogleTokenVerifier.GoogleClaims claims;
        try {
            claims = googleTokenVerifier.verify(request.idToken());
        } catch (Exception e) {
            throw refused("Google", e);
        }
        return oauth2Service.handleOAuth(
            claims.email(), claims.emailVerified(), claims.subject(), OAuthAccount.OAuthProvider.GOOGLE);
    }

    @PostMapping("/oauth/apple/callback")
    public AuthResponse appleCallback(@Valid @RequestBody OAuthCallbackRequest request) throws Exception {
        AppleTokenVerifier.AppleClaims claims;
        try {
            claims = appleTokenVerifier.verify(request.idToken());
        } catch (Exception e) {
            throw refused("Apple", e);
        }
        return oauth2Service.handleOAuth(
            claims.email(), claims.emailVerified(), claims.subject(), OAuthAccount.OAuthProvider.APPLE);
    }

    /**
     * 401, not 500, for a token we can't accept. The person only learns that it failed; the
     * reason (wrong audience, expired, keys not reachable) goes to the log, on one line.
     */
    private static InvalidTokenException refused(String provider, Exception e) {
        String reason = String.valueOf(e.getMessage()).replaceAll("[\\p{Cntrl}\\u0085\\u2028\\u2029]", " ");
        log.warn("{} sign-in refused: {}: {}", provider, e.getClass().getSimpleName(),
            reason.substring(0, Math.min(reason.length(), 300)));
        return new InvalidTokenException();
    }
}
