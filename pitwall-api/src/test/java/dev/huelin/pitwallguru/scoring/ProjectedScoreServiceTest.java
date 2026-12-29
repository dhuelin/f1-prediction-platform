package dev.huelin.pitwallguru.scoring;

import dev.huelin.pitwallguru.auth.api.AuthDirectory;
import dev.huelin.pitwallguru.auth.api.UserSummary;
import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.integration.f1data.LivePositionData;
import dev.huelin.pitwallguru.scoring.dto.*;
import dev.huelin.pitwallguru.scoring.internal.LeagueLookup;
import dev.huelin.pitwallguru.scoring.internal.PredictionLookup;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import dev.huelin.pitwallguru.scoring.service.ProjectedScoreService;
import dev.huelin.pitwallguru.scoring.service.ProximityScoreEngine;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** #181: the live leaderboard shows names, and only to league members. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class ProjectedScoreServiceTest {

    @Mock F1DataClient f1DataClient;
    @Mock PredictionLookup predictionLookup;
    @Mock LeagueLookup leagueLookup;
    @Mock RaceScoreRepository raceScoreRepository;
    @Mock AuthDirectory auth;

    ProjectedScoreService service;

    private final UUID me = UUID.randomUUID();
    private final UUID friend = UUID.randomUUID();
    private final UUID leagueId = UUID.randomUUID();

    private static final ScoringConfigData CONFIG = new ScoringConfigData(
        3, 10, List.of(new OffsetTier(1, 7)), 1, new BigDecimal("2.0"),
        true, true, true, true, true, null);

    @BeforeEach
    void setUp() {
        service = new ProjectedScoreService(f1DataClient, predictionLookup, leagueLookup,
            new ProximityScoreEngine(), raceScoreRepository, auth);
        when(leagueLookup.getMembers(leagueId)).thenReturn(List.of(
            new LeagueMemberData(me, 0, null), new LeagueMemberData(friend, 0, null)));
        when(leagueLookup.getConfigForRace(eq(leagueId), anyString(), anyInt())).thenReturn(CONFIG);
        when(f1DataClient.getLivePositions()).thenReturn(List.of(
            new LivePositionData(1, "VER", 1),
            new LivePositionData(4, "NOR", 2),
            new LivePositionData(16, "LEC", 3)));
        when(predictionLookup.getPredictions(eq("2026-05"), eq("RACE"), anyCollection())).thenReturn(List.of(
            new PredictionData(me, "RACE", List.of("VER", "NOR", "LEC"), List.of(), Instant.now())));
        when(auth.getUsers(anyCollection())).thenReturn(List.of(new UserSummary(me, "denis")));
        when(raceScoreRepository.sumPointsByLeagueId(leagueId)).thenReturn(List.of(new RaceScoreRepository.UserPoints() {
            public UUID getUserId() { return me; }
            public long getPoints() { return 40; }
        }));
    }

    @Test
    void entriesCarryUsernames_unknownWhenUserRowIsGone() {
        List<ProjectedStandingEntry> entries = service.computeProjected("2026-05", leagueId, 5, me);

        assertThat(entries).extracting(ProjectedStandingEntry::username)
            .containsExactly("denis", "(unknown)");
        assertThat(entries.get(0).projectedRacePoints()).isPositive();
        assertThat(entries.get(1).projectedRacePoints()).isZero();
        assertThat(entries.get(0).currentLeaguePoints()).isEqualTo(40);
    }

    @Test
    void nonMember_isForbidden() {
        assertThatThrownBy(() -> service.computeProjected("2026-05", leagueId, 5, UUID.randomUUID()))
            .isInstanceOfSatisfying(ResponseStatusException.class,
                e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN));
        verifyNoInteractions(f1DataClient);
    }

    @Test
    void askedAgainWithinSeconds_isNotComputedAgain_butStillOnlyForMembers() {
        service.computeProjected("2026-05", leagueId, 5, me);
        service.computeProjected("2026-05", leagueId, 5, friend);

        verify(predictionLookup, times(1)).getPredictions(any(), any(), anyCollection());
        assertThatThrownBy(() -> service.computeProjected("2026-05", leagueId, 5, UUID.randomUUID()))
            .isInstanceOf(ResponseStatusException.class);
    }
}
