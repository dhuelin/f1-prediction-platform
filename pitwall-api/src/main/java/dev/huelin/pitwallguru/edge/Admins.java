package dev.huelin.pitwallguru.edge;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.Arrays;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * The owner accounts: user ids listed in pitwall.admins (PITWALL_ADMINS,
 * comma-separated UUIDs). With the list empty, nobody is one.
 */
@Component
public class Admins {

    private final Set<UUID> ids;

    public Admins(@Value("${pitwall.admins:}") String admins) {
        this.ids = Arrays.stream(admins.split(","))
            .map(String::trim).filter(s -> !s.isEmpty())
            .map(UUID::fromString)
            .collect(Collectors.toUnmodifiableSet());
    }

    /** 403 unless the account is an admin. */
    public void require(UUID userId) {
        if (!ids.contains(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not an admin");
        }
    }
}
