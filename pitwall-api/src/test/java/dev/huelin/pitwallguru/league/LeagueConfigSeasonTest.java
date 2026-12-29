package dev.huelin.pitwallguru.league;

import dev.huelin.pitwallguru.f1data.service.OpenRounds;
import dev.huelin.pitwallguru.league.controller.LeagueController;
import dev.huelin.pitwallguru.league.dto.UpdateScoringConfigRequest;
import dev.huelin.pitwallguru.league.service.LeagueService;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Which season a rule change is stored for (#298). */
class LeagueConfigSeasonTest {

    private final LeagueService service = mock(LeagueService.class);
    private final OpenRounds openRounds = mock(OpenRounds.class);
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-11T12:00:00Z"), ZoneOffset.UTC);
    private final LeagueController controller = new LeagueController(service, openRounds, clock);
    private final UUID league = UUID.randomUUID();
    private final UUID admin = UUID.randomUUID();
    private final UpdateScoringConfigRequest req =
        new UpdateScoringConfigRequest(10, 10, null, 1, null, null, null, null, null, null);

    @Test
    void betweenSeasons_changeIsForNextSeason() {
        when(openRounds.firstOpenRound()).thenReturn(new OpenRounds.Result(OpenRounds.State.OPEN, 2027, 1));
        controller.updateConfig(league, admin, 1, req);
        verify(service).updateConfig(league, admin, req, 2027, 1);
    }

    @Test
    void noCalendar_changeIsForThisYear() {
        when(openRounds.firstOpenRound()).thenReturn(new OpenRounds.Result(OpenRounds.State.UNKNOWN, 0, 0));
        controller.updateConfig(league, admin, 3, req);
        verify(service).updateConfig(league, admin, req, 2026, 3);
    }

    @Test
    void roundAlreadyLocked_isRejected() {
        when(openRounds.firstOpenRound()).thenReturn(new OpenRounds.Result(OpenRounds.State.OPEN, 2026, 8));
        assertThatThrownBy(() -> controller.updateConfig(league, admin, 7, req))
            .isInstanceOf(IllegalArgumentException.class);
        verify(service, never()).updateConfig(any(), any(), any(), anyInt(), eq(7));
    }
}
