package dev.huelin.pitwallguru.scoring.api;

import dev.huelin.pitwallguru.scoring.internal.LeagueLookup;
import org.springframework.context.annotation.Lazy;

import dev.huelin.pitwallguru.scoring.repository.LeagueStandingRepository;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class ScoringDirectoryService implements ScoringDirectory {

    private final RaceScoreRepository raceScoreRepository;
    private final LeagueStandingRepository standingRepository;
    private final LeagueLookup leagueLookup;

    // @Lazy: the league domain depends on this directory (catch-up average),
    // and LeagueLookup depends on the league domain.
    public ScoringDirectoryService(RaceScoreRepository raceScoreRepository,
                                   LeagueStandingRepository standingRepository,
                                   @Lazy LeagueLookup leagueLookup) {
        this.raceScoreRepository = raceScoreRepository;
        this.standingRepository = standingRepository;
        this.leagueLookup = leagueLookup;
    }

    /** Points scored in the league plus the catch-up points granted on joining (#203). */
    @Override
    public int getBalance(UUID userId, UUID leagueId) {
        return raceScoreRepository.sumPointsByUserIdAndLeagueId(userId, leagueId)
            + leagueLookup.catchUpPoints(leagueId, userId);
    }

    @Override
    public int getLeagueAveragePoints(UUID leagueId) {
        return standingRepository.averagePointsByLeagueId(leagueId);
    }

    @Override
    public Map<UUID, RacePoints> getRacePoints(UUID leagueId, String raceId, String sessionType) {
        return raceScoreRepository.findByLeagueIdAndRaceIdAndSessionType(leagueId, raceId, sessionType).stream()
            .collect(Collectors.toMap(s -> s.getUserId(),
                s -> new RacePoints(s.getTopNPoints(), s.getBonusPoints(), s.getTotalPoints()), (a, b) -> a));
    }
}
