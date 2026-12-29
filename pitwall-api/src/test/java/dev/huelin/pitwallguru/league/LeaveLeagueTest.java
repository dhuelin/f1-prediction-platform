package dev.huelin.pitwallguru.league;

import dev.huelin.pitwallguru.auth.api.AuthDirectory;
import dev.huelin.pitwallguru.league.api.LeagueMemberRemovedEvent;
import dev.huelin.pitwallguru.league.model.League;
import dev.huelin.pitwallguru.league.model.LeagueMember;
import dev.huelin.pitwallguru.league.repository.LeagueMemberRepository;
import dev.huelin.pitwallguru.league.repository.LeagueRepository;
import dev.huelin.pitwallguru.league.repository.ScoringConfigRepository;
import dev.huelin.pitwallguru.league.service.LeagueService;
import dev.huelin.pitwallguru.scoring.api.ScoringDirectory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.context.ApplicationEventPublisher;

import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** POST /leagues/{leagueId}/leave (#174). */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class LeaveLeagueTest {

    @Mock LeagueRepository leagueRepository;
    @Mock LeagueMemberRepository memberRepository;
    @Mock ScoringConfigRepository configRepository;
    @Mock ScoringDirectory scoring;
    @Mock AuthDirectory auth;
    @Mock ApplicationEventPublisher events;

    LeagueService service;

    private final UUID leagueId = UUID.randomUUID();
    private final UUID adminId = UUID.randomUUID();
    private final UUID memberId = UUID.randomUUID();
    private League league;

    @BeforeEach
    void setUp() {
        service = new LeagueService(leagueRepository, memberRepository, configRepository, scoring, auth, events);
        league = new League();
        league.setId(leagueId);
        league.setAdminUserId(adminId);
        when(leagueRepository.findById(leagueId)).thenReturn(Optional.of(league));
        when(memberRepository.findByLeagueIdAndUserId(leagueId, adminId)).thenReturn(Optional.of(member(adminId)));
        when(memberRepository.findByLeagueIdAndUserId(leagueId, memberId)).thenReturn(Optional.of(member(memberId)));
    }

    private LeagueMember member(UUID userId) {
        LeagueMember m = new LeagueMember();
        m.setLeagueId(leagueId);
        m.setUserId(userId);
        return m;
    }

    @Test
    void memberLeaves_membershipDeletedAndScoringTold() {
        service.leaveLeague(leagueId, memberId);

        verify(memberRepository).delete(any(LeagueMember.class));
        verify(events).publishEvent(new LeagueMemberRemovedEvent(leagueId, memberId));
        verify(leagueRepository, never()).delete(any());
    }

    @Test
    void adminWithOtherMembers_mustTransferFirst() {
        when(memberRepository.countByLeagueId(leagueId)).thenReturn(2L);

        assertThatThrownBy(() -> service.leaveLeague(leagueId, adminId))
            .isInstanceOf(IllegalStateException.class);
        verify(memberRepository, never()).delete(any());
        verifyNoInteractions(events);
    }

    @Test
    void lastMemberAdminLeaves_leagueDeleted() {
        when(memberRepository.countByLeagueId(leagueId)).thenReturn(1L);

        service.leaveLeague(leagueId, adminId);

        verify(leagueRepository).delete(league);
        verify(events).publishEvent(new LeagueMemberRemovedEvent(leagueId, adminId));
    }

    @Test
    void nonMember_notFound() {
        UUID outsider = UUID.randomUUID();
        when(memberRepository.findByLeagueIdAndUserId(leagueId, outsider)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.leaveLeague(leagueId, outsider))
            .isInstanceOf(NoSuchElementException.class);
    }
}
