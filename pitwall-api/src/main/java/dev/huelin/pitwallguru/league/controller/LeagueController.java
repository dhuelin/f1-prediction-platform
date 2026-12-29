package dev.huelin.pitwallguru.league.controller;

import dev.huelin.pitwallguru.f1data.service.OpenRounds;
import java.time.Clock;
import java.time.Year;
import dev.huelin.pitwallguru.league.dto.*;
import dev.huelin.pitwallguru.league.service.LeagueService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/leagues")
public class LeagueController {

    private final LeagueService leagueService;
    private final OpenRounds openRounds;
    private final Clock clock;

    public LeagueController(LeagueService leagueService, OpenRounds openRounds, Clock clock) {
        this.openRounds = openRounds;
        this.leagueService = leagueService;
        this.clock = clock;
    }

    // #65 — Create league
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public LeagueResponse create(
            @RequestHeader("X-User-Id") UUID userId,
            @Valid @RequestBody CreateLeagueRequest request) {
        return leagueService.createLeague(userId, request);
    }

    // #65 — Browse public leagues
    @GetMapping
    public List<LeagueResponse> list() {
        return leagueService.listPublicLeagues();
    }

    // Leagues the caller is a member of. Declared before /{leagueId} for clarity;
    // Spring matches the literal path first regardless of order.
    @GetMapping("/mine")
    public List<LeagueResponse> listMine(@RequestHeader("X-User-Id") UUID userId) {
        return leagueService.listMyLeagues(userId);
    }

    // #65 — Get single league
    @GetMapping("/{leagueId}")
    public LeagueResponse get(
            @PathVariable UUID leagueId,
            @RequestHeader("X-User-Id") UUID userId) {
        return leagueService.getLeague(leagueId, userId);
    }

    // Join by invite code alone — the only identifier a user is given.
    // Declared separately from /{leagueId}/join, which joins a league you can
    // already see (and still enforces the code for private ones).
    @PostMapping("/join")
    public LeagueResponse joinByCode(
            @RequestHeader("X-User-Id") UUID userId,
            @Valid @RequestBody JoinLeagueRequest request) {
        return leagueService.joinByInviteCode(userId, request.inviteCode());
    }

    // #66 — Join league
    @PostMapping("/{leagueId}/join")
    @ResponseStatus(HttpStatus.CREATED)
    public LeagueResponse join(
            @PathVariable UUID leagueId,
            @RequestHeader("X-User-Id") UUID userId,
            @RequestBody(required = false) JoinLeagueRequest request) {
        return leagueService.joinLeague(userId, leagueId, request);
    }

    // #67 — Get scoring config
    @GetMapping("/{leagueId}/config")
    public ScoringConfigResponse getConfig(
            @PathVariable UUID leagueId,
            @RequestHeader("X-User-Id") UUID userId) {
        return leagueService.getConfig(leagueId, userId);
    }

    // #67 — Update scoring config (admin only), next race number required
    @PutMapping("/{leagueId}/config")
    public ScoringConfigResponse updateConfig(
            @PathVariable UUID leagueId,
            @RequestHeader("X-User-Id") UUID userId,
            @RequestParam int nextRace,
            @Valid @RequestBody UpdateScoringConfigRequest request) {
        // Rules apply from a race nobody has predicted yet: never rewrite the
        // rules of a race already locked or scored (#221).
        OpenRounds.Result open = openRounds.firstOpenRound();
        if (open.state() == OpenRounds.State.NONE_OPEN
                || (open.state() == OpenRounds.State.OPEN && nextRace < open.round())) {
            throw new IllegalArgumentException("Rule changes start at the next race that hasn't locked");
        }
        // The round is in the open round's season, which between seasons is
        // next season (#298). No calendar loaded: this year.
        int season = open.state() == OpenRounds.State.OPEN ? open.season() : Year.now(clock).getValue();
        return leagueService.updateConfig(leagueId, userId, request, season, nextRace);
    }

    // #163 — List league members with usernames
    @GetMapping("/{leagueId}/members")
    public List<LeagueMemberResponse> getMembers(
            @PathVariable UUID leagueId,
            @RequestHeader("X-User-Id") UUID userId) {
        return leagueService.getMembers(leagueId, userId);
    }

    // #69 — Remove member (admin only)
    @DeleteMapping("/{leagueId}/members/{targetUserId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeMember(
            @PathVariable UUID leagueId,
            @PathVariable UUID targetUserId,
            @RequestHeader("X-User-Id") UUID userId) {
        leagueService.removeMember(leagueId, userId, targetUserId);
    }

    // #174 — Leave a league (any member; the admin only as the last member)
    @PostMapping("/{leagueId}/leave")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void leaveLeague(
            @PathVariable UUID leagueId,
            @RequestHeader("X-User-Id") UUID userId) {
        leagueService.leaveLeague(leagueId, userId);
    }

    // #69 — Transfer admin
    @PostMapping("/{leagueId}/admin/transfer/{newAdminId}")
    public LeagueResponse transferAdmin(
            @PathVariable UUID leagueId,
            @PathVariable UUID newAdminId,
            @RequestHeader("X-User-Id") UUID userId) {
        return leagueService.transferAdmin(leagueId, userId, newAdminId);
    }
}
