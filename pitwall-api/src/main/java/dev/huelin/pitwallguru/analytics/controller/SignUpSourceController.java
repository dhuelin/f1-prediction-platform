package dev.huelin.pitwallguru.analytics.controller;

import dev.huelin.pitwallguru.analytics.usage.UsageStore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** The apps say once, right after sign-up, which link brought the player (#393). */
@RestController
public class SignUpSourceController {

    public record Request(@NotBlank @Size(max = 32) String source) {}

    private final UsageStore store;

    public SignUpSourceController(UsageStore store) {
        this.store = store;
    }

    /** Always 204: an account that is not new, or already has a source, stays as it is. */
    @PostMapping("/analytics/source")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void source(@RequestHeader("X-User-Id") UUID userId, @Valid @RequestBody Request request) {
        store.recordSource(userId, request.source());
    }
}
