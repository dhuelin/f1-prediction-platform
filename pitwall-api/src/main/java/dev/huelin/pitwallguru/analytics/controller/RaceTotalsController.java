package dev.huelin.pitwallguru.analytics.controller;

import dev.huelin.pitwallguru.analytics.usage.RaceTotals;
import dev.huelin.pitwallguru.analytics.usage.RaceTotalsService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * The numbers for the owner's dashboard (dhuelin/huelin-ops). It has a key, not
 * an account: without the right one the address does not exist.
 */
@RestController
public class RaceTotalsController {

    /** Also what EdgeFilter lets through without a token. */
    public static final String PATH = "/analytics/race-totals";

    private static final int SHORTEST_KEY = 32;

    private final RaceTotalsService totals;
    private final byte[] key;

    public RaceTotalsController(RaceTotalsService totals, @Value("${pitwall.stats-key:}") String key) {
        this.totals = totals;
        this.key = key.strip().getBytes(StandardCharsets.UTF_8);
    }

    @GetMapping(PATH)
    public ResponseEntity<RaceTotals> totals(@RequestHeader(value = "X-Pitwall-Stats-Key", required = false) String given) {
        boolean allowed = key.length >= SHORTEST_KEY && given != null
            && MessageDigest.isEqual(key, given.getBytes(StandardCharsets.UTF_8));
        if (!allowed) return ResponseEntity.notFound().build();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(totals.totals());
    }
}
