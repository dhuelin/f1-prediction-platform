package dev.huelin.pitwallguru.scoring.controller;

import dev.huelin.pitwallguru.scoring.dto.MyLeagueTotal;
import dev.huelin.pitwallguru.scoring.dto.MyRaceScore;
import dev.huelin.pitwallguru.scoring.dto.ProjectedStandingEntry;
import dev.huelin.pitwallguru.scoring.dto.RoundReport;
import dev.huelin.pitwallguru.scoring.dto.StandingEntry;
import dev.huelin.pitwallguru.scoring.model.RaceScore;
import dev.huelin.pitwallguru.scoring.repository.LeagueStandingRepository;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import dev.huelin.pitwallguru.scoring.internal.LeagueLookup;
import dev.huelin.pitwallguru.scoring.service.ProjectedScoreService;
import dev.huelin.pitwallguru.scoring.service.RoundReportService;
import dev.huelin.pitwallguru.scoring.service.StandingsReader;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/scores")
public class ScoringController {

    private final LeagueStandingRepository standingRepository;
    private final RaceScoreRepository raceScoreRepository;
    private final ProjectedScoreService projectedScoreService;

    private final LeagueLookup leagueLookup;
    private final StandingsReader standingsReader;
    private final RoundReportService roundReportService;

    public ScoringController(LeagueStandingRepository standingRepository,
                              RaceScoreRepository raceScoreRepository,
                              ProjectedScoreService projectedScoreService,
                              LeagueLookup leagueLookup,
                              StandingsReader standingsReader,
                              RoundReportService roundReportService) {
        this.roundReportService = roundReportService;
        this.standingsReader = standingsReader;
        this.standingRepository = standingRepository;
        this.raceScoreRepository = raceScoreRepository;
        this.projectedScoreService = projectedScoreService;
        this.leagueLookup = leagueLookup;
    }

    private void requireView(UUID leagueId, UUID requesterId) {
        if (!leagueLookup.canView(leagueId, requesterId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only members can view a private league");
        }
    }

    /** The caller's own points in a league; another user's balance is private (#196, #242). */
    @GetMapping("/balance/{userId}/leagues/{leagueId}")
    public int getBalance(@PathVariable UUID userId, @PathVariable UUID leagueId,
                          @RequestHeader("X-User-Id") UUID requesterId) {
        if (!userId.equals(requesterId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can only read your own balance");
        }
        return raceScoreRepository.sumPointsByUserIdAndLeagueId(userId, leagueId)
            + leagueLookup.catchUpPoints(leagueId, userId);
    }

    /** Average points in a league: public leagues, or members of a private one. */
    @GetMapping("/leagues/{leagueId}/average-points")
    public int getAveragePoints(@PathVariable UUID leagueId,
                                @RequestHeader("X-User-Id") UUID requesterId) {
        requireView(leagueId, requesterId);
        return standingRepository.averagePointsByLeagueId(leagueId);
    }

    /** Standings with the last round's points and places gained (#353): public leagues, or members of a private one (#196, #242). */
    @GetMapping("/leagues/{leagueId}/standings")
    public List<StandingEntry> getStandings(@PathVariable UUID leagueId,
                                            @RequestHeader("X-User-Id") UUID requesterId) {
        requireView(leagueId, requesterId);
        return standingsReader.standings(leagueId);
    }

    /**
     * The signed-in user's points per race, league and session, newest first:
     * the History screen shows each race's own points rather than the season total (#181).
     */
    @GetMapping("/me/races")
    public List<MyRaceScore> getMyRaceScores(@RequestHeader("X-User-Id") UUID userId) {
        return raceScoreRepository.findByUserId(userId).stream()
            .sorted(java.util.Comparator.comparing(RaceScore::getScoredAt).reversed())
            .map(MyRaceScore::of)
            .toList();
    }

    /** The signed-in user's points and rank in each of their leagues, in one request (#410). */
    @GetMapping("/me/leagues")
    public List<MyLeagueTotal> getMyLeagueTotals(@RequestHeader("X-User-Id") UUID userId) {
        return standingRepository.totalsOf(userId);
    }

    /** The last scored round in the signed-in user's leagues (#355); 204 before the first one. */
    @GetMapping("/me/last-round")
    public ResponseEntity<RoundReport> getLastRound(@RequestHeader("X-User-Id") UUID userId) {
        return roundReportService.lastRound(userId)
            .map(ResponseEntity::ok)
            .orElseGet(() -> ResponseEntity.noContent().build());
    }

    /** The signed-in user's points for one race, one entry per league and session (#181). */
    @GetMapping("/races/{raceId}/me")
    public List<MyRaceScore> getMyScoresForRace(@PathVariable String raceId,
                                                @RequestHeader("X-User-Id") UUID userId) {
        return raceScoreRepository.findByUserIdAndRaceId(userId, raceId).stream()
            .map(MyRaceScore::of)
            .toList();
    }

    /**
     * Returns projected race scores based on current live positions.
     * Not persisted — call repeatedly during a live race for real-time updates.
     */
    @GetMapping("/races/{raceId}/projected")
    public List<ProjectedStandingEntry> getProjectedStandings(
            @PathVariable String raceId,
            @RequestParam UUID leagueId,
            @RequestParam int raceNumber,
            @RequestHeader("X-User-Id") UUID userId) {
        return projectedScoreService.computeProjected(raceId, leagueId, raceNumber, userId);
    }
}
