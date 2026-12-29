package dev.huelin.pitwallguru.scoring.service;

import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.scoring.dto.PredictionData;
import dev.huelin.pitwallguru.scoring.dto.RoundReport;
import dev.huelin.pitwallguru.scoring.dto.RoundReport.BestPick;
import dev.huelin.pitwallguru.scoring.dto.RoundReport.LeagueRound;
import dev.huelin.pitwallguru.scoring.dto.ScoringConfigData;
import dev.huelin.pitwallguru.scoring.internal.LeagueLookup;
import dev.huelin.pitwallguru.scoring.internal.PredictionLookup;
import dev.huelin.pitwallguru.scoring.model.RaceScore;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.Collectors;

/** The race report on Home: the last scored round next to the player's leagues (#355). */
@Service
public class RoundReportService {

    private final RaceScoreRepository raceScoreRepository;
    private final LeagueLookup leagueLookup;
    private final PredictionLookup predictionLookup;
    private final F1DataClient f1DataClient;
    private final ProximityScoreEngine proximityEngine;

    public RoundReportService(RaceScoreRepository raceScoreRepository,
                              LeagueLookup leagueLookup,
                              PredictionLookup predictionLookup,
                              F1DataClient f1DataClient,
                              ProximityScoreEngine proximityEngine) {
        this.raceScoreRepository = raceScoreRepository;
        this.leagueLookup = leagueLookup;
        this.predictionLookup = predictionLookup;
        this.f1DataClient = f1DataClient;
        this.proximityEngine = proximityEngine;
    }

    /** Empty until a Grand Prix has been scored in one of the player's leagues. */
    public Optional<RoundReport> lastRound(UUID userId) {
        Set<UUID> leagueIds = leagueLookup.leaguesOf(Set.of(userId));
        if (leagueIds.isEmpty()) return Optional.empty();
        String raceId = raceScoreRepository.findLastFinishedRaceId(leagueIds);
        if (raceId == null) return Optional.empty();

        List<RaceScore> scores = raceScoreRepository.findByLeagueIdInAndRaceIdAndCancelledFalse(leagueIds, raceId);
        List<LeagueRound> leagues = scores.stream()
            .collect(Collectors.groupingBy(RaceScore::getLeagueId))
            .entrySet().stream()
            .map(e -> leagueRound(e.getKey(), e.getValue(), userId))
            .toList();
        List<RaceScore> mine = scores.stream().filter(s -> s.getUserId().equals(userId)).toList();
        return Optional.of(new RoundReport(raceId, leagues, bestPick(raceId, userId, mine)));
    }

    static LeagueRound leagueRound(UUID leagueId, List<RaceScore> scores, UUID userId) {
        Map<UUID, Integer> points = new HashMap<>();
        scores.forEach(s -> points.merge(s.getUserId(), s.getTotalPoints(), Integer::sum));
        Integer own = points.get(userId);
        Integer rank = own == null ? null : 1 + (int) points.values().stream().filter(p -> p > own).count();
        boolean tied = own != null && points.values().stream().filter(own::equals).count() > 1;
        var stats = points.values().stream().mapToInt(Integer::intValue).summaryStatistics();
        return new LeagueRound(leagueId, own, rank, tied, points.size(), (int) Math.round(stats.getAverage()), stats.getMax());
    }

    private record Candidate(BestPick pick, int points) {
        /** More points first, then the closer pick, then the higher place. */
        boolean beats(Candidate other) {
            if (other == null || points != other.points) return other == null || points > other.points;
            if (offset() != other.offset()) return offset() < other.offset();
            return pick.finishPosition() < other.pick.finishPosition();
        }

        private int offset() {
            return Math.abs(pick.finishPosition() - pick.predictedPosition());
        }
    }

    /** The pick with the most points in any of the leagues that scored it. */
    private BestPick bestPick(String raceId, UUID userId, List<RaceScore> mine) {
        int round = roundOf(raceId);
        Candidate best = null;
        for (String session : mine.stream().map(RaceScore::getSessionType).collect(Collectors.toCollection(TreeSet::new))) {
            List<String> picks = predictionLookup.findPrediction(userId, raceId, session)
                .map(PredictionData::rankedDriverCodes)
                .orElse(List.of());
            List<String> finishers = f1DataClient.classifiedDrivers(raceId, session);
            List<ScoringConfigData> rules = new ArrayList<>();
            mine.stream().filter(s -> s.getSessionType().equals(session))
                .forEach(s -> rules.add(leagueLookup.getConfigForRace(s.getLeagueId(), raceId, round)));
            for (int i = 0; i < picks.size(); i++) {
                int finish = finishers.indexOf(picks.get(i)) + 1;
                if (finish == 0) continue;
                int predicted = i + 1;
                int points = rules.stream()
                    .mapToInt(r -> proximityEngine.pointsFor(predicted, finish, r)).max().orElse(0);
                if (points <= 0) continue;
                Candidate next = new Candidate(new BestPick(session, picks.get(i), predicted, finish), points);
                if (next.beats(best)) best = next;
            }
        }
        return best == null ? null : best.pick();
    }

    /** Round of a race id like "2026-05"; 0 when it has none. */
    private static int roundOf(String raceId) {
        try {
            return Integer.parseInt(raceId.substring(raceId.indexOf('-') + 1));
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
