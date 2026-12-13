package com.f1predict.auth.service;

import com.f1predict.auth.dto.AuthResponse;
import com.f1predict.auth.exception.EmailAlreadyExistsException;
import com.f1predict.auth.exception.InvalidCredentialsException;
import com.f1predict.auth.model.OAuthAccount;
import com.f1predict.auth.model.User;
import com.f1predict.auth.repository.OAuthAccountRepository;
import com.f1predict.auth.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OAuth2Service {
    private final UserRepository userRepository;
    private final OAuthAccountRepository oauthAccountRepository;
    private final AuthService authService;
    /** Field-injected so the unit tests keep their constructor; null there. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private org.springframework.context.ApplicationEventPublisher events;

    public OAuth2Service(UserRepository userRepository,
                         OAuthAccountRepository oauthAccountRepository,
                         AuthService authService) {
        this.userRepository = userRepository;
        this.oauthAccountRepository = oauthAccountRepository;
        this.authService = authService;
    }

    /**
     * Signs in with a provider account, creating or linking a user on first use.
     *
     * An existing user is linked by email only when both sides have verified that
     * address: otherwise someone could register a victim's email with a password
     * and take over the account when the victim later signs in with Google/Apple.
     */
    @Transactional
    public AuthResponse handleOAuth(String email, boolean emailVerified, String providerSubject,
                                    OAuthAccount.OAuthProvider provider, String name) {
        return oauthAccountRepository
            .findByProviderAndProviderSubject(provider, providerSubject)
            .map(oauthAccount -> authService.issueTokens(oauthAccount.getUser()))
            .orElseGet(() -> {
                // On first login email is always present; on repeat logins OAuthAccount already exists
                // Guard defensively in case email is null
                User user;
                if (email != null && !emailVerified) {
                    throw new InvalidCredentialsException("Your " + provider.name().charAt(0)
                        + provider.name().substring(1).toLowerCase() + " email isn't verified.");
                }
                if (email != null) {
                    userRepository.findByEmail(email).ifPresent(existing -> {
                        if (!existing.isEmailVerified()) {
                            throw new EmailAlreadyExistsException(email);
                        }
                    });
                    user = userRepository.findByEmail(email)
                        .orElseGet(() -> {
                            User newUser = new User();
                            newUser.setEmail(email);
                            newUser.setUsername(generateUsername(name));
                            newUser.setEmailVerified(true);
                            return registered(userRepository.save(newUser));
                        });
                } else {
                    // No email — create a user without email (should not normally happen on first Apple login)
                    User newUser = new User();
                    newUser.setUsername(generateUsername(name));
                    newUser.setEmailVerified(true);
                    user = registered(userRepository.save(newUser));
                }
                OAuthAccount link = new OAuthAccount();
                link.setUser(user);
                link.setProvider(provider);
                link.setProviderSubject(providerSubject);
                oauthAccountRepository.save(link);
                return authService.issueTokens(user);
            });
    }

    private String generateUsername(String name) {
        String base = (name != null ? name : "user").toLowerCase().replaceAll("[^a-z0-9]", "");
        if (base.isEmpty()) base = "user";
        return base + "_" + (int)(Math.random() * 9999);
    }

    /** A new account: tell other domains (the global league adds it, #316). */
    private User registered(User user) {
        if (events != null) events.publishEvent(new com.f1predict.auth.api.UserRegisteredEvent(user.getId()));
        return user;
    }
}
