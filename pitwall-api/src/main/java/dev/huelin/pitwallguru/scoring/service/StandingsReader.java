package dev.huelin.pitwallguru.scoring.service;

import dev.huelin.pitwallguru.scoring.dto.StandingEntry;
import dev.huelin.pitwallguru.scoring.model.LeagueStanding;
import dev.huelin.pitwallguru.scoring.model.RaceScore;
import dev.huelin.pitwallguru.scoring.repository.LeagueStandingRepository;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import dev.huelin.pitwallguru.scoring.repository.SeasonScoreRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** A league's table with what the last scored round did to it (#353). */
@Service
public class StandingsReader {

    private final LeagueStandingRepository standingRepository;
    private final RaceScoreRepository raceScoreRepository;
    private final SeasonScoreRepository seasonScoreRepository;

    public StandingsReader(LeagueStandingRepository standingRepository,
                           RaceScoreRepository raceScoreRepository,
                           SeasonScoreRepository seasonScoreRepository) {
        this.standingRepository = standingRepository;
        this.raceScoreRepository = raceScoreRepository;
        this.seasonScoreRepository = seasonScoreRepository;
    }

    @Transactional(readOnly = true)
    public List<StandingEntry> standings(UUID leagueId) {
        Map<UUID, Integer> seasonPoints = new HashMap<>();
        seasonScoreRepository.findByLeagueId(leagueId)
            .forEach(s -> seasonPoints.merge(s.getUserId(), s.getTotalPoints(), Integer::sum));
        return withLastRound(
            standingRepository.findByLeagueIdOrderByRankAsc(leagueId),
            raceScoreRepository.findByLeagueId(leagueId),
            seasonPoints);
    }

    static List<StandingEntry> withLastRound(List<LeagueStanding> standings,
                                             List<RaceScore> scores,
                                             Map<UUID, Integer> seasonPoints) {
        // A cancelled session scores nothing, so it is not a round to compare with.
        // Race ids are "2026-07": season and two-digit round, so they sort in time order.
        String lastRound = scores.stream()
            .filter(s -> !s.isCancelled())
            .map(RaceScore::getRaceId)
            .max(Comparator.naturalOrder())
            .orElse(null);

        Map<UUID, Integer> gained = new HashMap<>();
        Set<UUID> scoredBefore = new HashSet<>();
        for (RaceScore s : scores) {
            if (s.isCancelled()) continue;
            if (s.getRaceId().equals(lastRound)) gained.merge(s.getUserId(), s.getTotalPoints(), Integer::sum);
            else scoredBefore.add(s.getUserId());
        }

        // Compared only among players who had scored before the round: a late joiner's
        // catch-up points must not look like a place lost or gained by the others.
        // Season points stay in on both sides, so the change is the round's alone.
        Map<UUID, Integer> after = new HashMap<>();
        Map<UUID, Integer> before = new HashMap<>();
        for (LeagueStanding s : standings) {
            UUID user = s.getUserId();
            if (!scoredBefore.contains(user)) continue;
            after.put(user, s.getTotalPoints());
            before.put(user, s.getTotalPoints() - gained.getOrDefault(user, 0));
        }

        return standings.stream()
            .map(s -> new StandingEntry(s.getUserId(), s.getTotalPoints(), s.getRank(),
                seasonPoints.getOrDefault(s.getUserId(), 0),
                gained.get(s.getUserId()),
                placesGained(s.getUserId(), before, after)))
            .toList();
    }

    private static Integer placesGained(UUID user, Map<UUID, Integer> before, Map<UUID, Integer> after) {
        if (!before.containsKey(user)) return null;
        return rankOf(before.get(user), before.values()) - rankOf(after.get(user), after.values());
    }

    /** Ties share a rank, as in StandingsService. */
    private static int rankOf(int points, Collection<Integer> all) {
        return 1 + (int) all.stream().filter(p -> p > points).count();
    }
}
