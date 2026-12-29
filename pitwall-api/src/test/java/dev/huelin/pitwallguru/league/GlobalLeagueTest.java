package dev.huelin.pitwallguru.league;

import dev.huelin.pitwallguru.auth.api.AuthDirectory;
import dev.huelin.pitwallguru.auth.api.UserRegisteredEvent;
import dev.huelin.pitwallguru.league.model.League;
import dev.huelin.pitwallguru.league.model.LeagueMember;
import dev.huelin.pitwallguru.league.model.ScoringConfig;
import dev.huelin.pitwallguru.league.repository.LeagueMemberRepository;
import dev.huelin.pitwallguru.league.repository.LeagueRepository;
import dev.huelin.pitwallguru.league.repository.ScoringConfigRepository;
import dev.huelin.pitwallguru.league.service.GlobalLeague;
import dev.huelin.pitwallguru.league.service.LeagueService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.transaction.PlatformTransactionManager;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.*;

/** #316: every player is in one global league, so a solo player's picks score. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class GlobalLeagueTest {

    @Mock LeagueRepository leagues;
    @Mock LeagueMemberRepository members;
    @Mock ScoringConfigRepository configs;
    @Mock LeagueService leagueService;
    @Mock AuthDirectory auth;
    @Mock PlatformTransactionManager transactions;

    final UUID leagueId = UUID.randomUUID();
    final UUID alice = UUID.randomUUID();
    final UUID bob = UUID.randomUUID();

    GlobalLeague global(boolean enabled) {
        return new GlobalLeague(enabled, leagues, members, configs, leagueService, auth, transactions);
    }

    League existing() {
        League l = new League();
        l.setId(leagueId);
        l.setName("Pitwall Guru Global");
        l.setGlobal(true);
        l.setAdminUserId(GlobalLeague.NO_ADMIN);
        return l;
    }

    @BeforeEach
    void setUp() {
        when(leagues.save(any(League.class))).thenAnswer(inv -> {
            League l = inv.getArgument(0);
            l.setId(leagueId);
            return l;
        });
        when(leagues.findByName(any())).thenReturn(Optional.empty());
        when(members.findByLeagueIdAndUserId(any(), any())).thenReturn(Optional.empty());
    }

    @Test
    void startupCreatesThePublicLeagueWithNoAdminAndClassicRules() {
        when(leagues.findFirstByGlobalTrue()).thenReturn(Optional.empty());
        when(auth.allUserIds()).thenReturn(List.of());

        global(true).onStartup();

        ArgumentCaptor<League> league = ArgumentCaptor.forClass(League.class);
        verify(leagues).save(league.capture());
        assertThat(league.getValue().isGlobal()).isTrue();
        assertThat(league.getValue().getVisibility()).isEqualTo("PUBLIC");
        assertThat(league.getValue().getAdminUserId()).isEqualTo(GlobalLeague.NO_ADMIN);
        assertThat(league.getValue().getName()).isEqualTo("Pitwall Guru Global");

        ArgumentCaptor<ScoringConfig> config = ArgumentCaptor.forClass(ScoringConfig.class);
        verify(configs).save(config.capture());
        assertThat(config.getValue().getLeagueId()).isEqualTo(leagueId);
        assertThat(config.getValue().getPredictionDepth()).isEqualTo(10);
        assertThat(config.getValue().getExactPositionPoints()).isEqualTo(10);
    }

    @Test
    void takenNameFallsBackToAnother() {
        when(leagues.findFirstByGlobalTrue()).thenReturn(Optional.empty());
        when(leagues.findByName("Pitwall Guru Global")).thenReturn(Optional.of(new League()));
        when(auth.allUserIds()).thenReturn(List.of());

        global(true).onStartup();

        ArgumentCaptor<League> league = ArgumentCaptor.forClass(League.class);
        verify(leagues).save(league.capture());
        assertThat(league.getValue().getName()).isEqualTo("Pitwall Guru Global League");
    }

    @Test
    void startupAddsEveryAccountNotInItYet() {
        when(leagues.findFirstByGlobalTrue()).thenReturn(Optional.of(existing()));
        when(auth.allUserIds()).thenReturn(List.of(alice, bob));
        when(members.findByLeagueIdAndUserId(leagueId, alice)).thenReturn(Optional.of(new LeagueMember()));

        global(true).onStartup();

        verify(leagues, never()).save(any());
        verify(leagueService, never()).joinLeague(eq(alice), any(), any());
        verify(leagueService).joinLeague(eq(bob), eq(leagueId), isNull());
    }

    @Test
    void aNewAccountJoins() {
        when(leagues.findFirstByGlobalTrue()).thenReturn(Optional.of(existing()));

        global(true).onRegistered(new UserRegisteredEvent(alice));

        verify(leagueService).joinLeague(eq(alice), eq(leagueId), isNull());
    }

    @Test
    void aFailedJoinNeverFailsTheSignUp() {
        when(leagues.findFirstByGlobalTrue()).thenReturn(Optional.of(existing()));
        when(leagueService.joinLeague(any(), any(), any())).thenThrow(new IllegalStateException("boom"));

        assertThatCode(() -> global(true).onRegistered(new UserRegisteredEvent(alice))).doesNotThrowAnyException();
    }

    @Test
    void switchedOffDoesNothing() {
        GlobalLeague off = global(false);
        off.onStartup();
        off.onRegistered(new UserRegisteredEvent(alice));

        verifyNoInteractions(leagues, leagueService, auth, configs);
    }
}
