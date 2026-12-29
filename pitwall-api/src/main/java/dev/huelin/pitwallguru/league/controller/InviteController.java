package dev.huelin.pitwallguru.league.controller;

import dev.huelin.pitwallguru.league.dto.InvitePreviewResponse;
import dev.huelin.pitwallguru.league.service.LeagueService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Public preview behind a shared invite link (#179). Lives outside /leagues so
 * the edge filter lets logged-out visitors through; it reveals only the league
 * name and size. The key is a private league's invite code (50 random bits) or a
 * public league's id.
 */
@RestController
@RequestMapping("/invites")
public class InviteController {

    private final LeagueService leagueService;

    public InviteController(LeagueService leagueService) {
        this.leagueService = leagueService;
    }

    @GetMapping("/{key}")
    public InvitePreviewResponse preview(@PathVariable String key) {
        return leagueService.previewInvite(key);
    }
}
