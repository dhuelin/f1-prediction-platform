package dev.huelin.pitwallguru.scoring.service;

import dev.huelin.pitwallguru.common.events.RaceResultFinalEvent;
import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.scoring.internal.LeagueLookup;
import dev.huelin.pitwallguru.scoring.internal.PredictionLookup;
import dev.huelin.pitwallguru.scoring.dto.*;
import dev.huelin.pitwallguru.scoring.model.RaceScore;
import dev.huelin.pitwallguru.scoring.repository.LeagueStandingRepository;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class ScoringOrchestrator {

    private static final Logger log = LoggerFactory.getLogger(ScoringOrchestrator.class);

    private final PredictionLookup predictionLookup;
    private final F1DataClient f1DataClient;
    private final LeagueLookup leagueLookup;
    private final ProximityScoreEngine proximityEngine;
    private final BonusBetScoreEngine bonusBetEngine;
    private final StandingsService standingsService;
    private final RaceScoreRepository raceScoreRepository;
    private final LeagueStandingRepository standingRepository;
    private final Clock clock;

    public ScoringOrchestrator(PredictionLookup predictionLookup,
                                F1DataClient f1DataClient,
                                LeagueLookup leagueLookup,
                                ProximityScoreEngine proximityEngine,
                                BonusBetScoreEngine bonusBetEngine,
                                StandingsService standingsService,
                                RaceScoreRepository raceScoreRepository,
                                LeagueStandingRepository standingRepository,
                                Clock clock) {
        this.clock = clock;
        this.predictionLookup = predictionLookup;
        this.f1DataClient = f1DataClient;
        this.leagueLookup = leagueLookup;
        this.proximityEngine = proximityEngine;
        this.bonusBetEngine = bonusBetEngine;
        this.standingsService = standingsService;
        this.raceScoreRepository = raceScoreRepository;
        this.standingRepository = standingRepository;
    }

    /**
     * Called on RACE_RESULT_FINAL and RESULT_AMENDED events.
     * Fetches all league IDs that have standings or prior scores for this race,
     * scores each user per league, persists race_scores, then recalculates standings.
     *
     * @return false when a league could not be scored, so the run has to be repeated
     */
    public boolean scoreRace(String raceId,
                          SessionCompleteEvent.SessionType sessionType,
                          List<RaceResultFinalEvent.DriverResult> rawResults,
                          String fastestLapDriver,
                          int safetyCarsDeployed,
                          boolean partialDistance,
                          boolean cancelled,
                          int raceNumber) {
        String sessionTypeStr = sessionType.name();

        // The feed has no partial-distance or cancelled flag; the owner's ruling (#192)
        // is read on every scoring run, so an amendment re-score keeps it.
        F1DataClient.ScoringTerms terms = f1DataClient.scoringTerms(raceId, sessionTypeStr);
        Session.Ruling ruling = terms.ruling();
        partialDistance = partialDistance || ruling == Session.Ruling.HALF_POINTS;
        cancelled = cancelled || ruling == Session.Ruling.CANCELLED;

        RaceResultData result = buildResultData(rawResults, fastestLapDriver, safetyCarsDeployed,
                partialDistance, cancelled);

        // Results are in, so the session's predictions are final, even if the lock at
        // qualifying was missed (no qualifying results, or both events at once).
        int lateLocked = predictionLookup.lockRemaining(raceId, sessionTypeStr);
        if (lateLocked > 0) {
            log.info("Locked {} {} predictions for {} at scoring time", lateLocked, sessionTypeStr, raceId);
        }
        List<PredictionData> allPredictions = predictionLookup.getPredictions(raceId, sessionTypeStr);
        if (allPredictions.isEmpty()) {
            log.info("No predictions found for race {} {} — nothing to score", raceId, sessionTypeStr);
            return true;
        }

        Instant deadline = terms.deadline();
        List<PredictionData> predictions = filterLatePredictions(allPredictions, deadline, raceId);

        // Collect distinct league IDs from: (a) all known standings, (b) prior scores for this race
        Set<UUID> leagueIds = new LinkedHashSet<>(standingRepository.findDistinctLeagueIds());
        leagueIds.addAll(raceScoreRepository.findDistinctLeagueIdsByRaceId(raceId));
        // (c) leagues of everyone who predicted: a new league has no standings until its first scored race.
        leagueIds.addAll(leagueLookup.leaguesOf(
            predictions.stream().map(PredictionData::userId).collect(java.util.stream.Collectors.toSet())));

        boolean allScored = true;
        for (UUID leagueId : leagueIds) {
            try {
                scoreLeague(leagueId, raceId, sessionType, sessionTypeStr,
                    predictions, result, partialDistance, cancelled, raceNumber, terms);
            } catch (RuntimeException e) {
                // One league's rules or data must never leave the leagues after it unscored.
                log.error("Failed to score league {} for {} {}", leagueId, raceId, sessionTypeStr, e);
                allScored = false;
            }
        }
        return allScored;
    }

    @Transactional
    public void scoreLeague(UUID leagueId,
                             String raceId,
                             SessionCompleteEvent.SessionType sessionType,
                             String sessionTypeStr,
                             List<PredictionData> predictions,
                             RaceResultData result,
                             boolean partialDistance,
                             boolean cancelled,
                             int raceNumber,
                             F1DataClient.ScoringTerms terms) {
        List<LeagueMemberData> members = leagueLookup.getMembers(leagueId);
        if (members.isEmpty()) return;

        ScoringConfigData config = leagueLookup.getConfigForRace(leagueId, raceId, raceNumber);
        if (sessionType == SessionCompleteEvent.SessionType.SPRINT && !config.sprintScoringEnabled()) {
            log.info("League {} doesn't score sprints; skipping {} SPRINT", leagueId, raceId);
            return;
        }

        // Someone who joined after this race was scored got it in their catch-up points.
        // A correction must not give them its points on top (#412).
        List<RaceScore> before = raceScoreRepository.findByLeagueIdAndRaceIdAndSessionType(leagueId, raceId, sessionTypeStr);
        boolean rescore = terms.completedAt() != null && (terms.scoredBefore() || !before.isEmpty());
        // While the race was cancelled it counted for nobody, so who joined then has nothing of it.
        Instant cancelledAt = !before.isEmpty() && before.stream().allMatch(RaceScore::isCancelled)
            ? before.stream().map(RaceScore::getScoredAt).max(Instant::compareTo).orElse(null) : null;

        List<RaceScore> scores = new ArrayList<>();
        for (PredictionData prediction : predictions) {
            LeagueMemberData member = members.stream()
                .filter(m -> m.userId().equals(prediction.userId()))
                .findFirst().orElse(null);
            if (member == null) continue;

            RaceScore score = raceScoreRepository
                .findByUserIdAndLeagueIdAndRaceIdAndSessionType(
                    prediction.userId(), leagueId, raceId, sessionTypeStr)
                .orElse(null);
            if (score == null) {
                Instant joined = member.joinedAt();
                boolean hasItInCatchUp = rescore && joined != null && joined.isAfter(terms.completedAt())
                    && (cancelledAt == null || joined.isBefore(cancelledAt));
                if (hasItInCatchUp) continue;
                score = new RaceScore();
            }

            score.setUserId(prediction.userId());
            score.setLeagueId(leagueId);
            score.setRaceId(raceId);
            score.setSessionType(sessionTypeStr);
            score.setPartialDistance(partialDistance);
            score.setCancelled(cancelled);
            score.setScoredAt(clock.instant());

            if (score.getStakeBudget() == null) {
                // Fixed at first scoring, cancelled or not, so a later re-score
                // (e.g. after un-cancelling) never counts points from races since.
                score.setStakeBudget(
                    raceScoreRepository.sumPointsByUserIdAndLeagueId(prediction.userId(), leagueId)
                        + member.catchUpPoints()
                        - score.getTotalPoints());
            }
            if (cancelled) {
                score.setTopNPoints(0);
                score.setBonusPoints(0);
                score.setTotalPoints(0);
            } else {
                int topN = proximityEngine.scoreTopN(
                    prediction.rankedDriverCodes(),
                    result.classifiedFinishers(),
                    config);

                // Points in this league before this race, fixed at first scoring (above).
                // Re-scoring an amended result reuses it, so points from sessions
                // scored since then never raise this race's stake limit.
                int available = score.getStakeBudget();
                int bonus = bonusBetEngine.scoreBets(
                    prediction.bets(),
                    result,
                    config,
                    available);

                // Partial distance: halve all points (integer floor toward zero)
                if (partialDistance) {
                    topN = topN / 2;
                    bonus = bonus / 2;
                }

                score.setTopNPoints(topN);
                score.setBonusPoints(bonus);
                score.setTotalPoints(topN + bonus);
            }

            scores.add(score);
        }

        // An account deleted or a member removed while this ran must not get its
        // scores written back after its own clean-up (#204): check membership again.
        Set<UUID> stillMembers = new java.util.HashSet<>();
        leagueLookup.getMembers(leagueId).forEach(m -> stillMembers.add(m.userId()));
        scores.removeIf(s -> !stillMembers.contains(s.getUserId()));

        raceScoreRepository.saveAll(scores);
        standingsService.recalculate(leagueId, raceId, sessionType);
    }

    /**
     * Returns predictions that were submitted before the qualifying deadline.
     * Predictions with a null updatedAt or a null deadline are always kept (fail open).
     */
    private List<PredictionData> filterLatePredictions(List<PredictionData> predictions,
                                                        Instant deadline,
                                                        String raceId) {
        if (deadline == null) return predictions;
        List<PredictionData> valid = predictions.stream()
            .filter(p -> p.updatedAt() == null || !p.updatedAt().isAfter(deadline))
            .toList();
        int dropped = predictions.size() - valid.size();
        if (dropped > 0) {
            log.warn("Dropping {} late prediction(s) for race {} (deadline={})", dropped, raceId, deadline);
        }
        return valid;
    }

    private RaceResultData buildResultData(List<RaceResultFinalEvent.DriverResult> raw,
                                            String fastestLapDriver,
                                            int safetyCarsDeployed,
                                            boolean partialDistance,
                                            boolean cancelled) {
        if (raw == null || raw.isEmpty()) {
            return new RaceResultData(List.of(), fastestLapDriver, List.of(),
                    safetyCarsDeployed, partialDistance, cancelled);
        }

        List<DriverResult> classified = raw.stream()
            .filter(r -> r.status() == RaceResultFinalEvent.DriverStatus.CLASSIFIED)
            .sorted(java.util.Comparator.comparingInt(RaceResultFinalEvent.DriverResult::finishPosition))
            .map(r -> new DriverResult(r.driverCode()))
            .collect(Collectors.toList());

        List<String> dnfDsqDns = raw.stream()
            .filter(r -> r.status() == RaceResultFinalEvent.DriverStatus.DNF
                      || r.status() == RaceResultFinalEvent.DriverStatus.DSQ
                      || r.status() == RaceResultFinalEvent.DriverStatus.DNS)
            .map(RaceResultFinalEvent.DriverResult::driverCode)
            .collect(Collectors.toList());

        return new RaceResultData(classified, fastestLapDriver, dnfDsqDns,
                safetyCarsDeployed, partialDistance, cancelled);
    }
}
