package dev.huelin.pitwallguru.scoring.service;

import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import dev.huelin.pitwallguru.scoring.dto.LeagueMemberData;
import dev.huelin.pitwallguru.scoring.internal.LeagueLookup;
import dev.huelin.pitwallguru.scoring.model.LeagueStanding;
import dev.huelin.pitwallguru.scoring.publisher.ScoringEventPublisher;
import dev.huelin.pitwallguru.scoring.repository.LeagueStandingRepository;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import dev.huelin.pitwallguru.scoring.repository.SeasonScoreRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class StandingsService {

    private final RaceScoreRepository raceScoreRepository;
    private final LeagueStandingRepository standingRepository;
    private final ScoringEventPublisher eventPublisher;
    private final Clock clock;
    private final LeagueLookup leagueLookup;
    private final SeasonScoreRepository seasonScoreRepository;

    public StandingsService(RaceScoreRepository raceScoreRepository,
                            LeagueStandingRepository standingRepository,
                            ScoringEventPublisher eventPublisher,
                            Clock clock,
                            LeagueLookup leagueLookup,
                            SeasonScoreRepository seasonScoreRepository) {
        this.seasonScoreRepository = seasonScoreRepository;
        this.clock = clock;
        this.leagueLookup = leagueLookup;
        this.raceScoreRepository = raceScoreRepository;
        this.standingRepository = standingRepository;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    public void recalculate(UUID leagueId, String raceId, SessionCompleteEvent.SessionType sessionType) {
        // Everyone who has scored here, plus current members who haven't yet:
        // a late joiner's catch-up points count from the next standings update (#203).
        Map<UUID, Integer> catchUp = leagueLookup.getMembers(leagueId).stream()
            .collect(Collectors.toMap(LeagueMemberData::userId, LeagueMemberData::catchUpPoints, (a, b) -> a));
        Set<UUID> userIds = raceScoreRepository.findByLeagueId(leagueId)
            .stream()
            .map(rs -> rs.getUserId())
            .collect(Collectors.toCollection(java.util.HashSet::new));
        userIds.addAll(catchUp.keySet());
        seasonScoreRepository.findByLeagueId(leagueId).forEach(s -> userIds.add(s.getUserId()));

        // Upsert standings for each user
        List<LeagueStanding> standings = new ArrayList<>();
        for (UUID userId : userIds) {
            int total = raceScoreRepository.sumPointsByUserIdAndLeagueId(userId, leagueId)
                + catchUp.getOrDefault(userId, 0)
                + seasonScoreRepository.sumPointsByUserIdAndLeagueId(userId, leagueId);
            LeagueStanding standing = standingRepository
                .findByUserIdAndLeagueId(userId, leagueId)
                .orElse(new LeagueStanding());
            standing.setUserId(userId);
            standing.setLeagueId(leagueId);
            standing.setTotalPoints(total);
            standing.setUpdatedAt(clock.instant());
            standings.add(standing);
        }

        // Assign ranks (ties share the same rank)
        standings.sort(Comparator.comparingInt(LeagueStanding::getTotalPoints).reversed());
        int rank = 1;
        for (int i = 0; i < standings.size(); i++) {
            if (i > 0 && standings.get(i).getTotalPoints() < standings.get(i - 1).getTotalPoints()) {
                rank = i + 1;
            }
            standings.get(i).setRank(rank);
        }

        standingRepository.saveAll(standings);

        eventPublisher.publishStandingsUpdated(raceId, sessionType, leagueId, standings.size());
    }
}
