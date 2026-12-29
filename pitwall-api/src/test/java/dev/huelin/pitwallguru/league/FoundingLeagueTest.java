package dev.huelin.pitwallguru.league;

import dev.huelin.pitwallguru.auth.api.AuthDirectory;
import dev.huelin.pitwallguru.league.dto.LeagueResponse;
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

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

/** #211: leagues created before the founding cutoff carry the "Founding league" flag. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class FoundingLeagueTest {

    @Mock LeagueRepository leagueRepository;
    @Mock LeagueMemberRepository memberRepository;
    @Mock ScoringConfigRepository configRepository;
    @Mock ScoringDirectory scoring;
    @Mock AuthDirectory auth;

    LeagueService service;
    private final UUID userId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        service = new LeagueService(leagueRepository, memberRepository, configRepository, scoring, auth,
            org.mockito.Mockito.mock(org.springframework.context.ApplicationEventPublisher.class));
    }

    private League league(String name, Instant createdAt) {
        League l = new League();
        l.setId(UUID.randomUUID());
        l.setName(name);
        l.setVisibility("PRIVATE");
        l.setAdminUserId(userId);
        l.setCreatedAt(createdAt);
        return l;
    }

    @Test
    void onlyLeaguesCreatedBeforeTheCutoffAreFounding() {
        League early = league("Early", Instant.parse("2027-02-20T10:00:00Z"));
        League late = league("Late", Instant.parse("2027-03-12T00:00:00Z"));
        LeagueMember m1 = new LeagueMember();
        m1.setLeagueId(early.getId());
        m1.setUserId(userId);
        LeagueMember m2 = new LeagueMember();
        m2.setLeagueId(late.getId());
        m2.setUserId(userId);
        when(memberRepository.findByUserId(userId)).thenReturn(List.of(m1, m2));
        when(leagueRepository.findAllById(List.of(early.getId(), late.getId())))
            .thenReturn(List.of(early, late));

        List<LeagueResponse> leagues = service.listMyLeagues(userId);

        assertThat(leagues).extracting(LeagueResponse::name, LeagueResponse::founding)
            .containsExactly(
                org.assertj.core.groups.Tuple.tuple("Early", true),
                org.assertj.core.groups.Tuple.tuple("Late", false));
    }
}
