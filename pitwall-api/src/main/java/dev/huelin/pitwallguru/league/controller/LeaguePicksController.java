package dev.huelin.pitwallguru.league.controller;

import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.league.dto.LeagueMemberResponse;
import dev.huelin.pitwallguru.league.service.LeagueService;
import dev.huelin.pitwallguru.prediction.api.PredictionDirectory;
import dev.huelin.pitwallguru.prediction.dto.InternalPredictionResponse;
import dev.huelin.pitwallguru.scoring.api.ScoringDirectory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * League members' picks for a race once it has locked (#215). Before the lock
 * they stay hidden, so nobody can copy a friend's prediction.
 */
@RestController
@RequestMapping("/leagues")
public class LeaguePicksController {

    private final LeagueService leagueService;
    private final PredictionDirectory predictions;
    private final ScoringDirectory scoring;
    private final F1DataClient f1Data;
    private final Clock clock;

    public LeaguePicksController(LeagueService leagueService, PredictionDirectory predictions,
                                 ScoringDirectory scoring, F1DataClient f1Data, Clock clock) {
        this.leagueService = leagueService;
        this.predictions = predictions;
        this.scoring = scoring;
        this.f1Data = f1Data;
        this.clock = clock;
    }

    public record Bet(String betType, String betValue, int stake) {}

    public record Points(int topNPoints, int bonusPoints, int totalPoints) {}

    /** picks empty = the member made no prediction. points null = not scored (yet). */
    public record MemberPicks(UUID userId, String username, List<String> picks, List<Bet> bets, Points points) {}

    public record PicksResponse(String raceId, String session, Instant lockedAt, boolean scored,
                                List<MemberPicks> members) {}

    public record Refusal(String code, String message, Instant locksAt) {}

    @GetMapping("/{leagueId}/races/{raceId}/picks")
    public ResponseEntity<?> picks(@PathVariable UUID leagueId,
                                   @PathVariable String raceId,
                                   @RequestParam(defaultValue = "RACE") String session,
                                   @RequestHeader("X-User-Id") UUID userId) {
        if (!session.equals("RACE") && !session.equals("SPRINT")) {
            return ResponseEntity.badRequest().body(new Refusal("BAD_SESSION", "session is RACE or SPRINT", null));
        }
        // Members only, public leagues included: picks are for the people playing.
        List<LeagueMemberResponse> members = leagueService.getMembers(leagueId, userId);
        if (members.stream().noneMatch(m -> m.userId().equals(userId))) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(new Refusal("NOT_A_MEMBER", "Only league members can see the league's picks.", null));
        }
        Instant deadline = f1Data.getPredictionDeadline(raceId, session);
        if (deadline == null || clock.instant().isBefore(deadline)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(new Refusal("NOT_LOCKED", "Picks are revealed when predictions lock.", deadline));
        }

        // Like scoring, ignore a prediction changed after the deadline (possible only
        // while the deadline couldn't be read): it never counted, so don't show it.
        Map<UUID, InternalPredictionResponse> byUser = predictions
            .getPredictions(raceId, session, members.stream().map(LeagueMemberResponse::userId).toList()).stream()
            .filter(p -> p.updatedAt() == null || !p.updatedAt().isAfter(deadline))
            .collect(Collectors.toMap(InternalPredictionResponse::userId, Function.identity(), (a, b) -> a));
        Map<UUID, ScoringDirectory.RacePoints> points = scoring.getRacePoints(leagueId, raceId, session);

        List<MemberPicks> rows = members.stream()
            .map(m -> {
                InternalPredictionResponse p = byUser.get(m.userId());
                ScoringDirectory.RacePoints rp = points.get(m.userId());
                return new MemberPicks(
                    m.userId(),
                    m.username(),
                    p == null ? List.of() : p.rankedDriverCodes(),
                    p == null ? List.of() : p.bets().stream()
                        .map(b -> new Bet(b.betType(), b.betValue(), b.stake())).toList(),
                    rp == null ? null : new Points(rp.topNPoints(), rp.bonusPoints(), rp.totalPoints()));
            })
            // Most points first once scored; otherwise who predicted, then by name.
            .sorted(Comparator
                .comparing((MemberPicks r) -> r.points() == null ? Integer.MIN_VALUE : r.points().totalPoints(),
                    Comparator.reverseOrder())
                .thenComparing(r -> r.picks().isEmpty())
                .thenComparing(r -> r.username() == null ? "" : r.username().toLowerCase()))
            .toList();
        return ResponseEntity.ok(new PicksResponse(raceId, session, deadline, !points.isEmpty(), rows));
    }
}
