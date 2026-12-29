package dev.huelin.pitwallguru.league.service;

import dev.huelin.pitwallguru.auth.api.UserDeletedEvent;
import dev.huelin.pitwallguru.league.model.League;
import dev.huelin.pitwallguru.league.model.LeagueMember;
import dev.huelin.pitwallguru.league.repository.LeagueMemberRepository;
import dev.huelin.pitwallguru.league.repository.LeagueRepository;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.util.Comparator;
import java.util.List;

/**
 * Removes a deleted user from every league. A league they administered passes to its
 * longest-standing remaining member; a league with no one left is deleted (its members
 * and scoring configs cascade).
 */
@Component
public class LeagueUserDeletionListener {

    private final LeagueRepository leagueRepository;
    private final LeagueMemberRepository memberRepository;

    public LeagueUserDeletionListener(LeagueRepository leagueRepository, LeagueMemberRepository memberRepository) {
        this.leagueRepository = leagueRepository;
        this.memberRepository = memberRepository;
    }

    @EventListener
    public void onUserDeleted(UserDeletedEvent event) {
        for (LeagueMember membership : memberRepository.findByUserId(event.userId())) {
            leagueRepository.findById(membership.getLeagueId()).ifPresent(league -> {
                if (event.userId().equals(league.getAdminUserId())) {
                    handOver(league, membership);
                }
            });
            if (memberRepository.existsById(membership.getId())) {
                memberRepository.delete(membership);
            }
        }
    }

    private void handOver(League league, LeagueMember leaving) {
        List<LeagueMember> others = memberRepository.findByLeagueId(league.getId()).stream()
            .filter(m -> !m.getId().equals(leaving.getId()))
            .sorted(Comparator.comparing(LeagueMember::getJoinedAt).thenComparing(LeagueMember::getUserId))
            .toList();
        if (others.isEmpty()) {
            // The DB cascade removes the league's members and configs; flushing here lets
            // the caller's existsById see that the (now stale) membership is gone.
            leagueRepository.delete(league);
            memberRepository.flush();
        } else {
            league.setAdminUserId(others.get(0).getUserId());
            leagueRepository.save(league);
        }
    }
}
