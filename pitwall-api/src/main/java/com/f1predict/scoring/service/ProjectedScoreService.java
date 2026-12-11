package com.f1predict.scoring.service;

import com.f1predict.auth.api.AuthDirectory;
import com.f1predict.auth.api.UserSummary;
import com.f1predict.integration.f1data.F1DataClient;
import com.f1predict.integration.f1data.LivePositionData;
import com.f1predict.scoring.internal.LeagueLookup;
import com.f1predict.scoring.internal.PredictionLookup;
import com.f1predict.scoring.dto.*;
import com.f1predict.scoring.repository.RaceScoreRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class ProjectedScoreService {

    private static final Logger log = LoggerFactory.getLogger(ProjectedScoreService.class);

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

        List<PredictionData> predictions = predictionLookup.getPredictions(raceId, "RACE");
        if (predictions.isEmpty()) {
            return List.of();
        }

        ScoringConfigData config = leagueLookup.getConfigForRace(leagueId, raceId, raceNumber);

        Map<UUID, String> usernames = auth
                .getUsers(members.stream().map(LeagueMemberData::userId).toList())
                .stream()
                .collect(Collectors.toMap(UserSummary::userId, UserSummary::username));

        return members.stream().map(member -> {
            PredictionData prediction = predictions.stream()
                    .filter(p -> p.userId().equals(member.userId()))
                    .findFirst()
                    .orElse(null);

            int projectedPoints = 0;
            if (prediction != null) {
                projectedPoints = proximityEngine.scoreTopN(
                        prediction.rankedDriverCodes(), currentOrder, config);
            }

            int currentPoints = raceScoreRepository.sumPointsByUserIdAndLeagueId(member.userId(), leagueId)
                    + member.catchUpPoints();
            return new ProjectedStandingEntry(member.userId(),
                    usernames.getOrDefault(member.userId(), "(unknown)"), projectedPoints, currentPoints);
        }).toList();
    }
}
