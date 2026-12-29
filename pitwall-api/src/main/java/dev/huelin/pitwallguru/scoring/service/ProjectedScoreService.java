package dev.huelin.pitwallguru.scoring.service;

import dev.huelin.pitwallguru.auth.api.AuthDirectory;
import dev.huelin.pitwallguru.auth.api.UserSummary;
import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.integration.f1data.LivePositionData;
import dev.huelin.pitwallguru.scoring.internal.LeagueLookup;
import dev.huelin.pitwallguru.scoring.internal.PredictionLookup;
import dev.huelin.pitwallguru.scoring.dto.*;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class ProjectedScoreService {

    private static final Logger log = LoggerFactory.getLogger(ProjectedScoreService.class);

    /** Live positions arrive every few seconds; a projection is good for as long. */
    private static final Duration KEEP = Duration.ofSeconds(5);

    private final ConcurrentHashMap<Key, Computed> recent = new ConcurrentHashMap<>();
    private final F1DataClient f1DataClient;
    private final PredictionLookup predictionLookup;
    private final LeagueLookup leagueLookup;
    private final ProximityScoreEngine proximityEngine;
    private final RaceScoreRepository raceScoreRepository;
    private final AuthDirectory auth;

    public ProjectedScoreService(F1DataClient f1DataClient,
                                  PredictionLookup predictionLookup,
                                  LeagueLookup leagueLookup,
                                  ProximityScoreEngine proximityEngine,
                                  RaceScoreRepository raceScoreRepository,
                                  AuthDirectory auth) {
        this.auth = auth;
        this.f1DataClient = f1DataClient;
        this.predictionLookup = predictionLookup;
        this.leagueLookup = leagueLookup;
        this.proximityEngine = proximityEngine;
        this.raceScoreRepository = raceScoreRepository;
    }

    /**
     * Computes projected race points for each league member based on current live positions.
     * Bonus bets are excluded — live bet state is unavailable mid-race.
     * Results are not persisted; they are ephemeral snapshots.
     *
     * Only members may ask: the entries carry usernames, and a private league's
     * roster is members-only (as on GET /leagues/{id}/members).
     */
    public List<ProjectedStandingEntry> computeProjected(String raceId, UUID leagueId, int raceNumber,
                                                         UUID requesterId) {
        List<LeagueMemberData> members = leagueLookup.getMembers(leagueId);
        if (members.stream().noneMatch(m -> m.userId().equals(requesterId))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not a member of this league");
        }

        // Everyone in the league asks after each live update: compute it once for all of them.
        return recent.compute(new Key(raceId, leagueId, raceNumber), (key, last) ->
            last != null && System.nanoTime() - last.at() < KEEP.toNanos() ? last
                : new Computed(System.nanoTime(), compute(raceId, leagueId, raceNumber, members))).entries();
    }

    private record Key(String raceId, UUID leagueId, int raceNumber) {}

    private record Computed(long at, List<ProjectedStandingEntry> entries) {}

    @Scheduled(fixedDelay = 600_000)
    void forgetOld() {
        recent.values().removeIf(c -> System.nanoTime() - c.at() > KEEP.toNanos());
    }

    private List<ProjectedStandingEntry> compute(String raceId, UUID leagueId, int raceNumber,
                                                 List<LeagueMemberData> members) {
        List<LivePositionData> livePositions = f1DataClient.getLivePositions();
        if (livePositions.isEmpty()) {
            log.debug("No live positions available — projected score unavailable for race {}", raceId);
            return List.of();
        }

        // Convert to DriverResult list ordered by current race position
        List<DriverResult> currentOrder = livePositions.stream()
                .sorted((a, b) -> Integer.compare(a.position(), b.position()))
                .map(p -> new DriverResult(p.driverCode()))
                .toList();

        Map<UUID, PredictionData> predictions = predictionLookup.getPredictions(raceId, "RACE",
                members.stream().map(LeagueMemberData::userId).toList()).stream()
            .collect(Collectors.toMap(PredictionData::userId, Function.identity(), (x, y) -> x));

        ScoringConfigData config = leagueLookup.getConfigForRace(leagueId, raceId, raceNumber);

        Map<UUID, String> usernames = auth
                .getUsers(members.stream().map(LeagueMemberData::userId).toList())
                .stream()
                .collect(Collectors.toMap(UserSummary::userId, UserSummary::username));

        Map<UUID, Long> points = raceScoreRepository.sumPointsByLeagueId(leagueId).stream()
                .collect(Collectors.toMap(RaceScoreRepository.UserPoints::getUserId,
                    RaceScoreRepository.UserPoints::getPoints));

        return members.stream().map(member -> {
            PredictionData prediction = predictions.get(member.userId());

            int projectedPoints = 0;
            if (prediction != null) {
                projectedPoints = proximityEngine.scoreTopN(
                        prediction.rankedDriverCodes(), currentOrder, config);
            }

            int currentPoints = points.getOrDefault(member.userId(), 0L).intValue()
                    + member.catchUpPoints();
            return new ProjectedStandingEntry(member.userId(),
                    usernames.getOrDefault(member.userId(), "(unknown)"), projectedPoints, currentPoints);
        }).toList();
    }
}
