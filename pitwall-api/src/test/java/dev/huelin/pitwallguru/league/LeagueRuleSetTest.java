package dev.huelin.pitwallguru.league;

import dev.huelin.pitwallguru.auth.api.AuthDirectory;
import dev.huelin.pitwallguru.league.dto.CreateLeagueRequest;
import dev.huelin.pitwallguru.league.model.League;
import dev.huelin.pitwallguru.league.model.ScoringConfig;
import dev.huelin.pitwallguru.league.repository.LeagueMemberRepository;
import dev.huelin.pitwallguru.league.repository.LeagueRepository;
import dev.huelin.pitwallguru.league.repository.ScoringConfigRepository;
import dev.huelin.pitwallguru.league.service.LeagueService;
import dev.huelin.pitwallguru.scoring.api.ScoringDirectory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.context.ApplicationEventPublisher;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Rule sets picked when creating a league (#291). */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class LeagueRuleSetTest {

    @Mock LeagueRepository leagueRepository;
    @Mock LeagueMemberRepository memberRepository;
    @Mock ScoringConfigRepository configRepository;
    @Mock ScoringDirectory scoring;
    @Mock AuthDirectory auth;
    @Mock ApplicationEventPublisher events;

    LeagueService service;
    private final UUID adminId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        service = new LeagueService(leagueRepository, memberRepository, configRepository, scoring, auth, events);
        when(leagueRepository.findByName(anyString())).thenReturn(Optional.empty());
        when(leagueRepository.findByInviteCode(anyString())).thenReturn(Optional.empty());
        when(leagueRepository.save(any(League.class))).thenAnswer(inv -> {
            League l = inv.getArgument(0);
            l.setId(UUID.randomUUID());
            return l;
        });
    }

    private ScoringConfig create(String rules, Integer depth, Boolean bets) {
        service.createLeague(adminId, new CreateLeagueRequest("Office League", "PRIVATE", depth, bets, rules));
        ArgumentCaptor<ScoringConfig> cfg = ArgumentCaptor.forClass(ScoringConfig.class);
        verify(configRepository).save(cfg.capture());
        return cfg.getValue();
    }

    @Test
    void classic_isTheDefaultConfig() {
        ScoringConfig c = create("CLASSIC", null, null);
        ScoringConfig d = new ScoringConfig();
        assertThat(c.getPredictionDepth()).isEqualTo(d.getPredictionDepth());
        assertThat(c.getExactPositionPoints()).isEqualTo(d.getExactPositionPoints());
        assertThat(c.getOffsetTiers()).isEqualTo(d.getOffsetTiers());
        assertThat(c.getInRangePoints()).isEqualTo(d.getInRangePoints());
        assertThat(c.getBetMultiplier()).isEqualByComparingTo(d.getBetMultiplier());
        assertThat(c.getActiveBets()).isEqualTo(d.getActiveBets());
        assertThat(c.isSprintScoringEnabled()).isTrue();
        assertThat(c.getSeasonPickPoints()).isEqualTo(d.getSeasonPickPoints());
        assertThat(c.isSeasonPicksEnabled()).isTrue();
        assertThat(c.getMaxStakePerBet()).isNull();
    }

    @Test
    void casual_top5_noBets_noSprints() {
        ScoringConfig c = create("casual", null, null);
        assertThat(c.getPredictionDepth()).isEqualTo(5);
        assertThat(c.getOffsetTiers()).isEqualTo("[{\"offset\":1,\"points\":5},{\"offset\":2,\"points\":3}]");
        assertThat(c.getInRangePoints()).isEqualTo(1);
        assertThat(c.getActiveBets()).doesNotContain("true");
        assertThat(c.isSprintScoringEnabled()).isFalse();
        assertThat(c.isSeasonPicksEnabled()).isTrue();
    }

    @Test
    void expert_onlyExactOrOneOff() {
        ScoringConfig c = create("EXPERT", null, null);
        assertThat(c.getExactPositionPoints()).isEqualTo(15);
        assertThat(c.getOffsetTiers()).isEqualTo("[{\"offset\":1,\"points\":5}]");
        assertThat(c.getInRangePoints()).isZero();
        assertThat(c.getSeasonPickPoints()).isEqualTo(30);
    }

    @Test
    void highStakes_tripleBets_cappedStake() {
        ScoringConfig c = create("HIGH_STAKES", null, null);
        assertThat(c.getBetMultiplier()).isEqualByComparingTo(new BigDecimal("3.0"));
        assertThat(c.getActiveBets()).doesNotContain("false");
        assertThat(c.getMaxStakePerBet()).isEqualTo(25);
    }

    @Test
    void ruleSet_winsOverOldWizardFields() {
        ScoringConfig c = create("CLASSIC", 5, false);
        assertThat(c.getPredictionDepth()).isEqualTo(10);
        assertThat(c.getActiveBets()).doesNotContain("false");
    }

    @Test
    void withoutRuleSet_oldWizardFieldsStillWork() {
        ScoringConfig c = create(null, 5, false);
        assertThat(c.getPredictionDepth()).isEqualTo(5);
        assertThat(c.getActiveBets()).doesNotContain("true");
    }

    @Test
    void unknownRuleSet_isRejectedBeforeAnythingIsSaved() {
        assertThatThrownBy(() -> service.createLeague(adminId,
                new CreateLeagueRequest("Office League", "PRIVATE", null, null, "WILD")))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessageContaining("CASUAL");
        verify(leagueRepository, never()).save(any());
    }
}
