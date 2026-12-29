package dev.huelin.pitwallguru.league;

import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.league.controller.LeaguePicksController;
import dev.huelin.pitwallguru.league.dto.LeagueMemberResponse;
import dev.huelin.pitwallguru.league.service.LeagueService;
import dev.huelin.pitwallguru.prediction.api.PredictionDirectory;
import dev.huelin.pitwallguru.prediction.dto.InternalPredictionResponse;
import dev.huelin.pitwallguru.scoring.api.ScoringDirectory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;

class LeaguePicksControllerTest {

    private static final Instant NOW = Instant.parse("2027-03-13T16:00:00Z");
    private static final UUID LEAGUE = UUID.randomUUID();
    private static final UUID ME = UUID.randomUUID();
    private static final UUID FRIEND = UUID.randomUUID();
    private static final UUID LURKER = UUID.randomUUID();

    private final LeagueService leagues = mock(LeagueService.class);
    private final PredictionDirectory predictions = mock(PredictionDirectory.class);
    private final ScoringDirectory scoring = mock(ScoringDirectory.class);
    private final F1DataClient f1 = mock(F1DataClient.class);
    private final LeaguePicksController controller =
        new LeaguePicksController(leagues, predictions, scoring, f1, Clock.fixed(NOW, ZoneOffset.UTC));

    @BeforeEach
    void members() {
        when(leagues.getMembers(LEAGUE, ME)).thenReturn(List.of(
            new LeagueMemberResponse(ME, "me", true, NOW),
            new LeagueMemberResponse(FRIEND, "friend", false, NOW),
            new LeagueMemberResponse(LURKER, "lurker", false, NOW)));
        when(leagues.getMembers(LEAGUE, UUID.fromString("00000000-0000-0000-0000-000000000001"))).thenReturn(List.of(
            new LeagueMemberResponse(ME, "me", true, NOW)));
    }

    @Test
    void hiddenBeforeTheLock() {
        when(f1.getPredictionDeadline("2027-01", "RACE")).thenReturn(NOW.plusSeconds(60));

        ResponseEntity<?> res = controller.picks(LEAGUE, "2027-01", "RACE", ME);

        assertThat(res.getStatusCode().value()).isEqualTo(403);
        assertThat(((LeaguePicksController.Refusal) res.getBody()).code()).isEqualTo("NOT_LOCKED");
        verify(predictions, never()).getPredictions(any(), any(), any());
    }

    @Test
    void notForOutsidersOfAPublicLeague() {
        when(f1.getPredictionDeadline("2027-01", "RACE")).thenReturn(NOW.minusSeconds(60));
        UUID outsider = UUID.fromString("00000000-0000-0000-0000-000000000001");

        ResponseEntity<?> res = controller.picks(LEAGUE, "2027-01", "RACE", outsider);

        assertThat(res.getStatusCode().value()).isEqualTo(403);
        assertThat(((LeaguePicksController.Refusal) res.getBody()).code()).isEqualTo("NOT_A_MEMBER");
    }

    @Test
    void afterTheLockEveryMembersPicksWithPoints() {
        when(f1.getPredictionDeadline("2027-01", "RACE")).thenReturn(NOW.minusSeconds(60));
        when(predictions.getPredictions(eq("2027-01"), eq("RACE"), any())).thenReturn(List.of(
            new InternalPredictionResponse(ME, "RACE", List.of("VER", "NOR"), List.of(
                new InternalPredictionResponse.InternalBetData("FASTEST_LAP", 10, "VER")), NOW.minusSeconds(120)),
            new InternalPredictionResponse(FRIEND, "RACE", List.of("NOR", "VER"), List.of(), NOW.minusSeconds(120)),
            // Not in this league: never shown.
            new InternalPredictionResponse(UUID.randomUUID(), "RACE", List.of("HAM"), List.of(), NOW.minusSeconds(120))));
        when(scoring.getRacePoints(LEAGUE, "2027-01", "RACE")).thenReturn(Map.of(
            ME, new ScoringDirectory.RacePoints(14, -10, 4),
            FRIEND, new ScoringDirectory.RacePoints(20, 0, 20)));

        ResponseEntity<?> res = controller.picks(LEAGUE, "2027-01", "RACE", ME);

        assertThat(res.getStatusCode().value()).isEqualTo(200);
        var body = (LeaguePicksController.PicksResponse) res.getBody();
        assertThat(body.scored()).isTrue();
        assertThat(body.members()).extracting(LeaguePicksController.MemberPicks::username)
            .containsExactly("friend", "me", "lurker");
        assertThat(body.members().get(1).bets()).containsExactly(new LeaguePicksController.Bet("FASTEST_LAP", "VER", 10));
        assertThat(body.members().get(2).picks()).isEmpty();
        assertThat(body.members().get(2).points()).isNull();
    }

    @Test
    void hiddenWhenTheDeadlineIsUnknown() {
        when(f1.getPredictionDeadline("2027-01", "RACE")).thenReturn(null);
        assertThat(controller.picks(LEAGUE, "2027-01", "RACE", ME).getStatusCode().value()).isEqualTo(403);
    }

    @Test
    void sprintUsesTheSprintDeadline() {
        when(f1.getPredictionDeadline("2027-01", "SPRINT")).thenReturn(NOW.minusSeconds(60));
        when(f1.getPredictionDeadline("2027-01", "RACE")).thenReturn(NOW.plusSeconds(86_400));
        when(predictions.getPredictions(eq("2027-01"), eq("SPRINT"), any())).thenReturn(List.of(
            new InternalPredictionResponse(FRIEND, "SPRINT", List.of("PIA"), List.of(), NOW.minusSeconds(3600))));
        when(scoring.getRacePoints(LEAGUE, "2027-01", "SPRINT")).thenReturn(Map.of());

        assertThat(controller.picks(LEAGUE, "2027-01", "SPRINT", ME).getStatusCode().value()).isEqualTo(200);
        assertThat(controller.picks(LEAGUE, "2027-01", "RACE", ME).getStatusCode().value()).isEqualTo(403);
    }

    @Test
    void aPredictionChangedAfterTheDeadlineIsNotShown() {
        // Scoring ignores it too: it never counted.
        when(f1.getPredictionDeadline("2027-01", "RACE")).thenReturn(NOW.minusSeconds(60));
        when(predictions.getPredictions(eq("2027-01"), eq("RACE"), any())).thenReturn(List.of(
            new InternalPredictionResponse(FRIEND, "RACE", List.of("NOR"), List.of(), NOW.minusSeconds(30))));
        when(scoring.getRacePoints(LEAGUE, "2027-01", "RACE")).thenReturn(Map.of());

        var body = (LeaguePicksController.PicksResponse) controller.picks(LEAGUE, "2027-01", "RACE", ME).getBody();
        assertThat(body.members()).allSatisfy(m -> assertThat(m.picks()).isEmpty());
    }

    @Test
    void anUnknownSessionIsABadRequest() {
        assertThat(controller.picks(LEAGUE, "2027-01", "QUALIFYING", ME).getStatusCode().value()).isEqualTo(400);
    }
}
