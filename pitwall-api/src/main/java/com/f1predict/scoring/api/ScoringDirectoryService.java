package com.f1predict.scoring.api;

import com.f1predict.scoring.internal.LeagueLookup;
import org.springframework.context.annotation.Lazy;

import com.f1predict.scoring.repository.LeagueStandingRepository;
import com.f1predict.scoring.repository.RaceScoreRepository;
import org.springframework.stereotype.Service;

import java.util.UUID;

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
}
