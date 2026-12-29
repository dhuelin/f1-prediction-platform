package dev.huelin.pitwallguru.prediction.service;

import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.prediction.dto.SeasonPicksRequest;
import dev.huelin.pitwallguru.prediction.dto.SeasonPicksResponse;
import dev.huelin.pitwallguru.prediction.model.SeasonPrediction;
import dev.huelin.pitwallguru.prediction.repository.SeasonPredictionRepository;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class SeasonPredictionServiceTest {

    private static final Instant NOW = Instant.parse("2027-02-20T12:00:00Z");
    private static final UUID ME = UUID.randomUUID();
    private static final SeasonPicksRequest PICKS = new SeasonPicksRequest(
        List.of("NOR", "VER", "LEC"), List.of("McLaren", "Ferrari", "Red Bull"));

    private final SeasonPredictionRepository repo = mock(SeasonPredictionRepository.class);
    private final F1DataClient f1 = mock(F1DataClient.class);
    private final SeasonPredictionService service =
        new SeasonPredictionService(repo, f1, Clock.fixed(NOW, ZoneOffset.UTC));

    private static final F1DataClient.Lineup LINEUP = new F1DataClient.Lineup(2027, List.of(
        new F1DataClient.DriverOption("NOR", "Lando Norris", "McLaren"),
        new F1DataClient.DriverOption("VER", "Max Verstappen", "Red Bull"),
        new F1DataClient.DriverOption("LEC", "Charles Leclerc", "Ferrari")));

    {
        when(repo.findByUserIdAndSeason(any(), anyInt())).thenReturn(Optional.empty());
        when(repo.save(any())).thenAnswer(i -> i.getArgument(0));
        when(f1.seasonDrivers(anyInt())).thenReturn(LINEUP);
    }

    @Test
    void openUntilTheOpenersQualifying() {
        when(f1.getPredictionDeadline("2027-01", "RACE")).thenReturn(NOW.plusSeconds(3600));

        SeasonPicksResponse saved = service.save(ME, 2027, PICKS);

        assertThat(saved.drivers()).containsExactly("NOR", "VER", "LEC");
        assertThat(saved.locked()).isFalse();
        assertThat(saved.updatedAt()).isEqualTo(NOW);
    }

    @Test
    void lockedFromTheOpenersQualifying() {
        when(f1.getPredictionDeadline("2027-01", "RACE")).thenReturn(NOW);

        assertThatThrownBy(() -> service.save(ME, 2027, PICKS)).isInstanceOf(IllegalStateException.class);
        assertThat(service.get(ME, 2027).locked()).isTrue();
        verify(repo, never()).save(any());
    }

    @Test
    void atASprintOpenerSprintQualifyingLocks() {
        when(f1.getPredictionDeadline("2027-01", "SPRINT")).thenReturn(NOW);
        when(f1.getPredictionDeadline("2027-01", "RACE")).thenReturn(NOW.plusSeconds(86_400));

        assertThat(service.lockTime(2027)).isEqualTo(NOW);
        assertThatThrownBy(() -> service.save(ME, 2027, PICKS)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void unknownCalendarKeepsThisSeasonOpenAndPastSeasonsLocked() {
        assertThat(service.get(ME, 2027).locked()).isFalse();
        assertThat(service.get(ME, 2027).lockedAt()).isNull();
        assertThat(service.get(ME, 2026).locked()).isTrue();
        assertThatThrownBy(() -> service.save(ME, 2026, PICKS)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void picksAreForNextSeasonOnceThisOneIsOver() {
        assertThat(service.currentSeason()).isEqualTo(2027);
        when(f1.isSeasonOver(2027)).thenReturn(true);
        assertThat(service.currentSeason()).isEqualTo(2028);
    }

    @Test
    void offersTheSeasonsDriversAndTheirTeams() {
        when(f1.seasonDrivers(2027)).thenReturn(new F1DataClient.Lineup(2026, List.of(
            new F1DataClient.DriverOption("NOR", "Lando Norris", "McLaren"),
            new F1DataClient.DriverOption("LEC", "Charles Leclerc", "Ferrari"),
            new F1DataClient.DriverOption("PIA", "Oscar Piastri", "McLaren"))));

        SeasonPicksResponse r = service.get(ME, 2027);

        assertThat(r.driverOptions()).extracting(SeasonPicksResponse.DriverOption::code).containsExactly("NOR", "LEC", "PIA");
        assertThat(r.constructorOptions()).containsExactly("Ferrari", "McLaren");
        assertThat(r.lineupSeason()).isEqualTo(2026);
    }

    @Test
    void withoutTheOpenerTheSeasonsFirstSessionLocks() {
        when(f1.firstSessionOfSeason(2027)).thenReturn(NOW.minusSeconds(1));
        assertThat(service.get(ME, 2027).locked()).isTrue();
        assertThatThrownBy(() -> service.save(ME, 2027, PICKS)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void onlyPicksFromTheLineup() {
        assertThatThrownBy(() -> service.save(ME, 2027, new SeasonPicksRequest(
            List.of("NOR", "VER", "XYZ"), List.of("McLaren", "Ferrari", "Red Bull"))))
            .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(ME, 2027, new SeasonPicksRequest(
            List.of("NOR", "VER", "LEC"), List.of("McLaren", "Ferrari", "Sauber"))))
            .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void notTooFarAhead() {
        assertThatThrownBy(() -> service.save(ME, 2029, PICKS)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void picksMustBeDifferent() {
        assertThatThrownBy(() -> service.save(ME, 2027, new SeasonPicksRequest(
            List.of("NOR", "NOR", "LEC"), List.of("McLaren", "Ferrari", "Red Bull"))))
            .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.save(ME, 2027, new SeasonPicksRequest(
            List.of("NOR", "VER", "LEC"), List.of("McLaren", " McLaren", "Red Bull"))))
            .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void savingAgainReplacesThePicks() {
        SeasonPrediction existing = new SeasonPrediction();
        existing.setUserId(ME);
        existing.setSeason(2027);
        existing.setDrivers(List.of("HAM", "RUS", "ANT"));
        existing.setConstructors(List.of("Mercedes", "Ferrari", "McLaren"));
        when(repo.findByUserIdAndSeason(ME, 2027)).thenReturn(Optional.of(existing));

        service.save(ME, 2027, PICKS);

        assertThat(existing.getDrivers()).containsExactly("NOR", "VER", "LEC");
        verify(repo).save(existing);
    }
}
