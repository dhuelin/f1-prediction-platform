package dev.huelin.pitwallguru.league;

import dev.huelin.pitwallguru.auth.api.AuthDirectory;
import dev.huelin.pitwallguru.league.dto.InvitePreviewResponse;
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

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

/** GET /invites/{key} and who sees the invite code (#179). */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class InvitePreviewTest {

    @Mock LeagueRepository leagueRepository;
    @Mock LeagueMemberRepository memberRepository;
    @Mock ScoringConfigRepository configRepository;
    @Mock ScoringDirectory scoring;
    @Mock AuthDirectory auth;
    @Mock ApplicationEventPublisher events;

    LeagueService service;
    private final UUID adminId = UUID.randomUUID();
    private final UUID memberId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        service = new LeagueService(leagueRepository, memberRepository, configRepository, scoring, auth, events);
    }

    private League league(String visibility, String code) {
        League l = new League();
        l.setId(UUID.randomUUID());
        l.setName("Friday Pit Crew");
        l.setVisibility(visibility);
        l.setInviteCode(code);
        l.setAdminUserId(adminId);
        when(leagueRepository.findById(l.getId())).thenReturn(Optional.of(l));
        when(memberRepository.countByLeagueId(l.getId())).thenReturn(4L);
        return l;
    }

    @Test
    void privateLeague_previewByCode_anyCasing() {
        League l = league("PRIVATE", "ABCDEFGHJK");
        when(leagueRepository.findByInviteCode("ABCDEFGHJK")).thenReturn(Optional.of(l));

        InvitePreviewResponse p = service.previewInvite(" abcdefghjk ");

        assertThat(p.name()).isEqualTo("Friday Pit Crew");
        assertThat(p.memberCount()).isEqualTo(4);
        assertThat(p.leagueId()).isEqualTo(l.getId());
    }

    @Test
    void privateLeague_notFoundById() {
        League l = league("PRIVATE", "ABCDEFGHJK");
        assertThatThrownBy(() -> service.previewInvite(l.getId().toString()))
            .isInstanceOf(NoSuchElementException.class);
    }

    @Test
    void publicLeague_previewById() {
        League l = league("PUBLIC", null);
        assertThat(service.previewInvite(l.getId().toString()).visibility()).isEqualTo("PUBLIC");
    }

    @Test
    void unknownCode_notFound() {
        when(leagueRepository.findByInviteCode("NOPE")).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.previewInvite("nope")).isInstanceOf(NoSuchElementException.class);
    }

    @Test
    void privateLeague_visibleToMembers_forbiddenToOutsiders() {
        League l = league("PRIVATE", "ABCDEFGHJK");
        LeagueMember m = new LeagueMember();
        m.setLeagueId(l.getId());
        m.setUserId(memberId);
        when(memberRepository.findByLeagueIdAndUserId(l.getId(), memberId)).thenReturn(Optional.of(m));

        assertThat(service.getLeague(l.getId(), memberId).inviteCode()).isEqualTo("ABCDEFGHJK");
        assertThat(service.getLeague(l.getId(), adminId).inviteCode()).isEqualTo("ABCDEFGHJK");
        assertThatThrownBy(() -> service.getLeague(l.getId(), UUID.randomUUID())).isInstanceOf(SecurityException.class);
    }

    @Test
    void createWithWizardFormat_setsDepthAndDisablesBets() {
        when(leagueRepository.findByName("Top Five")).thenReturn(Optional.empty());
        when(leagueRepository.findByInviteCode(org.mockito.ArgumentMatchers.anyString())).thenReturn(Optional.empty());
        when(leagueRepository.save(org.mockito.ArgumentMatchers.any(League.class))).thenAnswer(inv -> {
            League l = inv.getArgument(0);
            l.setId(UUID.randomUUID());
            return l;
        });
        org.mockito.ArgumentCaptor<dev.huelin.pitwallguru.league.model.ScoringConfig> cfg =
            org.mockito.ArgumentCaptor.forClass(dev.huelin.pitwallguru.league.model.ScoringConfig.class);

        service.createLeague(adminId,
            new dev.huelin.pitwallguru.league.dto.CreateLeagueRequest("Top Five", "PRIVATE", 5, false));

        org.mockito.Mockito.verify(configRepository).save(cfg.capture());
        assertThat(cfg.getValue().getPredictionDepth()).isEqualTo(5);
        assertThat(cfg.getValue().getActiveBets()).doesNotContain("true");
    }
}
