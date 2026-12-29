package dev.huelin.pitwallguru.sim;

import dev.huelin.pitwallguru.f1data.model.Session;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

class ReplayF1FeedTest {

    static ReplaySeason season;

    @BeforeAll
    static void load() {
        season = ReplaySeason.load(2026, new ObjectMapper());
    }

    @Test
    void recordedSeason_isComplete() {
        assertThat(season.races()).hasSize(23);
        assertThat(season.drivers()).hasSizeGreaterThanOrEqualTo(22);
        for (var race : season.races()) {
            int round = Integer.parseInt(race.round());
            assertThat(race.qualifying()).as("qualifying time of round %d", round).isNotNull();
            assertThat(season.resultsOf(round, Session.SessionType.RACE)).as("race results of round %d", round).isNotEmpty();
            if (race.isSprintWeekend()) {
                assertThat(race.sprintShootoutSession()).as("sprint qualifying of round %d", round).isNotNull();
                assertThat(season.resultsOf(round, Session.SessionType.SPRINT)).as("sprint results of round %d", round).isNotEmpty();
            }
        }
    }

    @Test
    void defaultStart_isBeforeEverySession() {
        Instant start = season.defaultStart();
        Instant firstQuali = ReplayF1Feed.sessionStart(season.race(1), Session.SessionType.QUALIFYING);
        assertThat(start).isBefore(firstQuali);
    }

    @Test
    void results_appearOnlyAfterTheSessionHasBeenRun() {
        Instant raceStart = ReplayF1Feed.sessionStart(season.race(1), Session.SessionType.RACE);

        var before = new ReplayF1Feed(season, Clock.fixed(raceStart.plusSeconds(3600), java.time.ZoneOffset.UTC));
        assertThat(before.fetchSessionResults(2026, 1, Session.SessionType.RACE)).isEmpty();
        // The calendar and the drivers are known from the start of the season.
        assertThat(before.fetchCalendar(2026)).hasSize(23);
        assertThat(before.fetchDrivers(2026)).isNotEmpty();

        var after = new ReplayF1Feed(season, Clock.fixed(raceStart.plusSeconds(3 * 3600), java.time.ZoneOffset.UTC));
        var results = after.fetchSessionResults(2026, 1, Session.SessionType.RACE);
        assertThat(results).isNotEmpty();
        assertThat(results.get(0).position()).isEqualTo("1");
        assertThat(after.fetchSessionResults(2025, 1, Session.SessionType.RACE)).isEmpty();
    }

    @Test
    void amendedResults_replaceTheOriginalsOnceOut() {
        Instant amendedAt = season.amendedAt(3, Session.SessionType.RACE);
        var before = new ReplayF1Feed(season, Clock.fixed(amendedAt.minusSeconds(60), java.time.ZoneOffset.UTC));
        var after = new ReplayF1Feed(season, Clock.fixed(amendedAt, java.time.ZoneOffset.UTC));

        assertThat(before.fetchSessionResults(2026, 3, Session.SessionType.RACE).get(1).driver().code()).isEqualTo("PIA");
        var amended = after.fetchSessionResults(2026, 3, Session.SessionType.RACE);
        assertThat(amended.get(1).driver().code()).isEqualTo("LEC");
        assertThat(amended).filteredOn(r -> r.driver().code().equals("GAS"))
            .extracting(r -> r.positionText()).containsExactly("D");
    }

    @Test
    void lateResults_stayHiddenUntilTheyAreOut() {
        Instant usual = ReplayF1Feed.sessionStart(season.race(8), Session.SessionType.RACE)
            .plus(ReplayF1Feed.publicationDelay(Session.SessionType.RACE));
        var feed = new ReplayF1Feed(season, Clock.fixed(usual.plusSeconds(3600), java.time.ZoneOffset.UTC));
        assertThat(feed.fetchSessionResults(2026, 8, Session.SessionType.RACE)).isEmpty();
    }
}
