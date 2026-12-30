package dev.huelin.pitwallguru.auth.repository;

import dev.huelin.pitwallguru.auth.model.OAuthAccount;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface OAuthAccountRepository extends JpaRepository<OAuthAccount, UUID> {
    Optional<OAuthAccount> findByProviderAndProviderSubject(
            OAuthAccount.OAuthProvider provider, String providerSubject);
    List<OAuthAccount> findByUserIdAndProvider(UUID userId, OAuthAccount.OAuthProvider provider);
}
