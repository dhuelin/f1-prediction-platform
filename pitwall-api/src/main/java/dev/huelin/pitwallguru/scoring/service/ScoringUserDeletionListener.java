package dev.huelin.pitwallguru.scoring.service;

import dev.huelin.pitwallguru.auth.api.UserDeletedEvent;
import dev.huelin.pitwallguru.league.api.LeagueMemberJoinedEvent;
import dev.huelin.pitwallguru.league.api.LeagueMemberRemovedEvent;
import dev.huelin.pitwallguru.scoring.model.LeagueStanding;
import dev.huelin.pitwallguru.scoring.repository.LeagueStandingRepository;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Erases a deleted user's scores and standings, then re-ranks the leagues they were
 * in so nobody is left behind a gap (1, 3, 4…).
 */
@Component
public class ScoringUserDeletionListener {

    private final RaceScoreRepository raceScoreRepository;
    private final LeagueStandingRepository standingRepository;

    public ScoringUserDeletionListener(RaceScoreRepository raceScoreRepository,
                                       LeagueStandingRepository standingRepository) {
        this.raceScoreRepository = raceScoreRepository;
        this.standingRepository = standingRepository;
    }

    @EventListener
    public void onUserDeleted(UserDeletedEvent event) {
        UUID userId = event.userId();
        List<LeagueStanding> own = standingRepository.findByUserId(userId);
        Set<UUID> leagueIds = own.stream().map(LeagueStanding::getLeagueId).collect(Collectors.toSet());

        raceScoreRepository.deleteAll(raceScoreRepository.findByUserId(userId));
        standingRepository.deleteAll(own);
        standingRepository.flush();

        for (UUID leagueId : leagueIds) {
            rerank(standingRepository.findByLeagueIdOrderByRankAsc(leagueId));
        }
    }

    /** A member left or was removed: drop their scores and standing in that league only. */
    @EventListener
    public void onMemberRemoved(LeagueMemberRemovedEvent event) {
        raceScoreRepository.deleteAll(
            raceScoreRepository.findByUserIdAndLeagueId(event.userId(), event.leagueId()));
        standingRepository.findByUserIdAndLeagueId(event.userId(), event.leagueId())
            .ifPresent(standingRepository::delete);
        standingRepository.flush();
        rerank(standingRepository.findByLeagueIdOrderByRankAsc(event.leagueId()));
    }

    /** A member joined: they show in the standings with their catch-up points at once. */
    @EventListener
    public void onMemberJoined(LeagueMemberJoinedEvent event) {
        LeagueStanding standing = standingRepository.findByUserIdAndLeagueId(event.userId(), event.leagueId())
            .orElseGet(LeagueStanding::new);
        standing.setUserId(event.userId());
        standing.setLeagueId(event.leagueId());
        standing.setTotalPoints(event.catchUpPoints()
            + raceScoreRepository.sumPointsByUserIdAndLeagueId(event.userId(), event.leagueId()));
        standing.setUpdatedAt(java.time.Instant.now());
        standingRepository.saveAndFlush(standing);
        List<LeagueStanding> all = standingRepository.findByLeagueIdOrderByRankAsc(event.leagueId());
        rerank(all);
        standingRepository.saveAll(all);
    }

    /** Same rule as StandingsService: by points descending, ties share a rank. */
    static void rerank(List<LeagueStanding> standings) {
        List<LeagueStanding> sorted = standings.stream()
            .sorted(Comparator.comparingInt(LeagueStanding::getTotalPoints).reversed())
            .toList();
        int rank = 1;
        for (int i = 0; i < sorted.size(); i++) {
            if (i > 0 && sorted.get(i).getTotalPoints() < sorted.get(i - 1).getTotalPoints()) {
                rank = i + 1;
            }
            sorted.get(i).setRank(rank);
        }
    }
}
