package com.f1predict.auth.api;

import com.f1predict.auth.model.User;
import com.f1predict.auth.repository.UserRepository;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class AuthDirectoryService implements AuthDirectory {

    private final UserRepository userRepository;

    public AuthDirectoryService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Override
    public List<UserSummary> getUsers(Collection<UUID> userIds) {
        if (userIds == null || userIds.isEmpty()) return List.of();
        return userRepository.findAllById(userIds).stream()
            .map(u -> new UserSummary(u.getId(), u.getUsername()))
            .toList();
    }

    @Override
    public boolean exists(UUID userId) {
        return userId != null && userRepository.existsById(userId);
    }

    @Override
    public Optional<String> email(UUID userId) {
        if (userId == null) return Optional.empty();
        return userRepository.findById(userId).map(User::getEmail);
    }

    @Override
    public List<UUID> allUserIds() {
        return userRepository.findAllIds();
    }

    @Override
    public long countUsers() {
        return userRepository.count();
    }

    @Override
    public Map<UUID, Instant> signUpsSince(Instant since) {
        return userRepository.findByCreatedAtGreaterThanEqual(since).stream()
            .collect(Collectors.toMap(User::getId, User::getCreatedAt));
    }
}
