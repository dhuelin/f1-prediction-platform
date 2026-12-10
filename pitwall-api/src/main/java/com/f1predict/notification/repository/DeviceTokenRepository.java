package com.f1predict.notification.repository;

import com.f1predict.notification.model.DeviceToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DeviceTokenRepository extends JpaRepository<DeviceToken, Long> {
    List<DeviceToken> findByUserId(UUID userId);
    Optional<DeviceToken> findByUserIdAndToken(UUID userId, String token);

    /** A device belongs to whoever signed in on it last. */
    @Transactional
    void deleteByTokenAndUserIdNot(String token, UUID userId);
}
