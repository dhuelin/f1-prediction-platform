package com.f1predict.scoring;

import com.f1predict.league.api.LeagueMemberRemovedEvent;
import com.f1predict.scoring.model.LeagueStanding;
import com.f1predict.scoring.model.RaceScore;
import com.f1predict.scoring.repository.LeagueStandingRepository;
import com.f1predict.scoring.repository.RaceScoreRepository;
import com.f1predict.scoring.service.ScoringUserDeletionListener;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

/** Leaving or being removed from a league drops that league's scores only (#174). */
class MemberRemovedScoringTest {

    private final RaceScoreRepository raceScores = mock(RaceScoreRepository.class);
    private final LeagueStandingRepository standings = mock(LeagueStandingRepository.class);
    private final ScoringUserDeletionListener listener = new ScoringUserDeletionListener(raceScores, standings);

    private final UUID leagueId = UUID.randomUUID();
    private final UUID leaver = UUID.randomUUID();

    private static LeagueStanding standing(int points, int rank) {
        LeagueStanding s = new LeagueStanding();
        s.setUserId(UUID.randomUUID());
        s.setTotalPoints(points);
        s.setRank(rank);
        return s;
    }

    @Test
    void dropsLeaversScoresAndStandingInThatLeague_thenReranksWithTies() {
        List<RaceScore> leaverScores = List.of(new RaceScore());
        LeagueStanding leaverStanding = standing(90, 1);
        when(raceScores.findByUserIdAndLeagueId(leaver, leagueId)).thenReturn(leaverScores);
        when(standings.findByUserIdAndLeagueId(leaver, leagueId)).thenReturn(Optional.of(leaverStanding));
        LeagueStanding a = standing(50, 2);
        LeagueStanding b = standing(50, 2);
        LeagueStanding c = standing(10, 4);
        when(standings.findByLeagueIdOrderByRankAsc(leagueId)).thenReturn(List.of(a, b, c));

        listener.onMemberRemoved(new LeagueMemberRemovedEvent(leagueId, leaver));

        verify(raceScores).deleteAll(leaverScores);
        verify(standings).delete(leaverStanding);
        verify(raceScores, never()).findByUserId(any());
        assertThat(List.of(a.getRank(), b.getRank(), c.getRank())).containsExactly(1, 1, 3);
    }
}
