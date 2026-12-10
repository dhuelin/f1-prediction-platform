package com.f1predict.auth.controller;

import com.f1predict.auth.dto.UserSummaryResponse;
import com.f1predict.auth.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

/**
 * Service-to-service lookups. The API gateway refuses every path with an
 * {@code internal} segment, so this is only reachable inside the Docker network.
 */
@RestController
@RequestMapping("/auth/internal")
public class InternalUserController {

    static final int MAX_IDS = 500;

    private final UserRepository userRepository;

    public InternalUserController(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    /** Batch lookup of usernames by user id. Unknown ids are left out of the result. */
    @GetMapping("/users")
    public List<UserSummaryResponse> users(@RequestParam List<UUID> ids) {
        if (ids.size() > MAX_IDS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "At most " + MAX_IDS + " ids per request");
        }
        return userRepository.findAllById(ids).stream()
            .map(u -> new UserSummaryResponse(u.getId(), u.getUsername()))
            .toList();
    }
}
