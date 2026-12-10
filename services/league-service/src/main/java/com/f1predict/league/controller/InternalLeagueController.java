package com.f1predict.league.controller;

import com.f1predict.league.dto.InternalMemberResponse;
import com.f1predict.league.dto.InternalScoringConfigResponse;
import com.f1predict.league.service.LeagueService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Service-to-service endpoints. The API gateway refuses every path containing
 * {@code /internal/}, so these are only reachable inside the Docker network.
 */
@RestController
@RequestMapping("/leagues/{leagueId}/internal")
public class InternalLeagueController {

    private final LeagueService leagueService;

    public InternalLeagueController(LeagueService leagueService) {
        this.leagueService = leagueService;
    }

    @GetMapping("/members")
    public List<InternalMemberResponse> members(@PathVariable UUID leagueId) {
        return leagueService.getInternalMembers(leagueId);
    }

    @GetMapping("/config")
    public InternalScoringConfigResponse config(
            @PathVariable UUID leagueId,
            @RequestParam int raceNumber) {
        return leagueService.getConfigForRace(leagueId, raceNumber);
    }
}
