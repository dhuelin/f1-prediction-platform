package dev.huelin.pitwallguru.auth.service;

import dev.huelin.pitwallguru.auth.dto.AuthResponse;
import dev.huelin.pitwallguru.auth.exception.EmailAlreadyExistsException;
import dev.huelin.pitwallguru.auth.exception.InvalidCredentialsException;
import dev.huelin.pitwallguru.auth.model.OAuthAccount;
import dev.huelin.pitwallguru.auth.model.User;
import dev.huelin.pitwallguru.auth.repository.OAuthAccountRepository;
import dev.huelin.pitwallguru.auth.repository.UserRepository;
import dev.huelin.pitwallguru.names.NeutralNames;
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
                                    OAuthAccount.OAuthProvider provider) {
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
                            neutralName(newUser);
                            newUser.setEmailVerified(true);
                            return registered(userRepository.save(newUser));
                        });
                } else {
                    // No email — create a user without email (should not normally happen on first Apple login)
                    User newUser = new User();
                    neutralName(newUser);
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

    /** Not the provider's name: everyone in the global league would see it. The app asks for one (#380). */
    private void neutralName(User user) {
        user.setUsername(NeutralNames.next("Player", userRepository::existsByUsername));
        user.setUsernameChosen(false);
    }

    /** A new account: tell other domains (the global league adds it, #316). */
    private User registered(User user) {
        if (events != null) events.publishEvent(new dev.huelin.pitwallguru.auth.api.UserRegisteredEvent(user.getId()));
        return user;
    }
}
