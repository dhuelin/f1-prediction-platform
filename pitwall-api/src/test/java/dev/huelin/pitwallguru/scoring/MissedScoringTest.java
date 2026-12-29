package dev.huelin.pitwallguru.scoring;

import dev.huelin.pitwallguru.common.events.RaceResultFinalEvent;
import dev.huelin.pitwallguru.common.events.RaceResultFinalEvent.DriverResult;
import dev.huelin.pitwallguru.common.events.RaceResultFinalEvent.DriverStatus;
import dev.huelin.pitwallguru.common.events.SessionCompleteEvent;
import dev.huelin.pitwallguru.f1data.client.F1Feed;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaResultDto;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.publisher.F1EventPublisher;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import dev.huelin.pitwallguru.f1data.repository.RaceResultRepository;
import dev.huelin.pitwallguru.f1data.repository.SessionRepository;
import dev.huelin.pitwallguru.f1data.service.ResultAmendmentService;
import dev.huelin.pitwallguru.league.controller.LeaguePicksController;
import dev.huelin.pitwallguru.league.dto.CreateLeagueRequest;
import dev.huelin.pitwallguru.league.service.LeagueService;
import dev.huelin.pitwallguru.notification.model.DeviceToken;
import dev.huelin.pitwallguru.notification.push.PushDispatcher;
import dev.huelin.pitwallguru.notification.repository.DeviceTokenRepository;
import dev.huelin.pitwallguru.scoring.model.LeagueStanding;
import dev.huelin.pitwallguru.scoring.model.RaceScore;
import dev.huelin.pitwallguru.scoring.repository.LeagueStandingRepository;
import dev.huelin.pitwallguru.scoring.repository.RaceScoreRepository;
import dev.huelin.pitwallguru.scoring.service.SessionScoringService;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Points survive a lost scoring event (#375), and reading a league's picks stays cheap (#378). */
@SpringBootTest(properties = {"pitwall.reminders.scheduled=false", "spring.jpa.properties.hibernate.generate_statistics=true"})
@Testcontainers
class MissedScoringTest {

    private static final String RACE = "2099-01";

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry r) {
        r.add("spring.datasource.url", postgres::getJdbcUrl);
        r.add("spring.datasource.username", postgres::getUsername);
        r.add("spring.datasource.password", postgres::getPassword);
    }

    @MockitoBean PushDispatcher pushDispatcher;
    @Autowired SessionScoringService scoring;
    @Autowired LeagueService leagues;
    @Autowired LeaguePicksController picks;
    @Autowired LeagueStandingRepository standings;
    @Autowired RaceScoreRepository scores;
    @Autowired DeviceTokenRepository tokens;
    @Autowired ApplicationEventPublisher events;
    @Autowired EntityManagerFactory entityManagerFactory;
    @Autowired JdbcTemplate jdbc;
    @Autowired RaceRepository races;
    @Autowired RaceResultRepository results;
    @Autowired SessionRepository sessions;
    @Autowired PlatformTransactionManager transactionManager;

    private final UUID player = UUID.randomUUID();
    private UUID league;

    @BeforeEach
    void aFinishedRaceNobodyScored() {
        league = leagues.createLeague(player, new CreateLeagueRequest("League " + player, "PUBLIC")).id();
        Timestamp start = Timestamp.from(Instant.now().minus(Duration.ofHours(3)));
        jdbc.update("INSERT INTO races (id, season, round, race_name, circuit_name, country, race_date, qualifying_deadline) "
            + "VALUES (?, 2099, 1, 'Test Grand Prix', 'Test Circuit', 'Testland', ?, ?)", RACE, start, start);
        jdbc.update("INSERT INTO sessions (race_id, session_type, scheduled_at, completed, completed_at, results_version) "
            + "VALUES (?, 'RACE', ?, true, now(), 1)", RACE, start);
        result("VER", 1);
        result("NOR", 2);
        predict(player, "VER", "NOR");
    }

    @AfterEach
    void cleanUp() {
        tokens.deleteAll();
        for (String table : List.of("race_scores", "league_standings", "predictions", "race_results", "sessions", "races")) {
            jdbc.update("DELETE FROM " + table);
        }
    }

    @Test
    void theCreatorIsInTheTableAtOnce() {
        assertThat(standings.findByLeagueIdOrderByRankAsc(league)).singleElement()
            .satisfies(s -> assertThat(s.getUserId()).isEqualTo(player))
            .extracting(LeagueStanding::getRank).isEqualTo(1);
    }

    @Test
    void whoJoinsAfterTheRaceGetsNoPointsOfItsCorrection() {
        scoring.catchUp();
        UUID late = UUID.randomUUID();
        predict(late, "VER", "NOR");
        leagues.joinLeague(late, league, null);
        jdbc.update("UPDATE sessions SET results_version = results_version + 1 WHERE race_id = ?", RACE);

        scoring.catchUp();

        assertThat(scores.findByUserIdAndLeagueId(late, league)).isEmpty();
        assertThat(points()).isPositive();
    }

    @Test
    void aLostScoringEvent_isCaughtUpOn_withoutAPush() {
        device();

        scoring.catchUp();

        assertThat(points()).isPositive();
        assertThat(standings.findByLeagueIdOrderByRankAsc(league).get(0).getTotalPoints()).isEqualTo(points());
        assertThat(unscored()).isZero();
        verify(pushDispatcher, after(500).never()).dispatch(anyList(), any());
    }

    @Test
    void anAmendmentWhoseEventWasLost_isScoredToo() {
        scoring.catchUp();
        int before = points();
        jdbc.update("UPDATE race_results SET finish_position = 3 - finish_position WHERE race_id = ?", RACE);
        jdbc.update("UPDATE sessions SET results_version = results_version + 1 WHERE race_id = ?", RACE);

        scoring.catchUp();

        assertThat(points()).isLessThan(before);
        assertThat(unscored()).isZero();
    }

    @Test
    void resultsThatArriveInParts_endWithThePointsOfTheFullResult() {
        scoring.catchUp();
        int full = points();
        jdbc.update("DELETE FROM race_results WHERE race_id = ? AND driver_code = 'NOR'", RACE);
        jdbc.update("UPDATE sessions SET results_version = results_version + 1 WHERE race_id = ?", RACE);
        scoring.catchUp();
        assertThat(points()).isLessThan(full);
        F1Feed feed = mock(F1Feed.class);
        when(feed.fetchSessionResults(2099, 1, Session.SessionType.RACE)).thenReturn(List.of(
            new JolpicaResultDto("1", new JolpicaResultDto.Driver("VER"), "Finished", null, "1"),
            new JolpicaResultDto("2", new JolpicaResultDto.Driver("NOR"), "Finished", null, "2")));

        boolean changed = new ResultAmendmentService(feed, races, results, sessions, mock(F1EventPublisher.class),
            Clock.systemUTC(), transactionManager).recheck(RACE, Session.SessionType.RACE);
        scoring.catchUp();

        assertThat(changed).isTrue();
        assertThat(points()).isEqualTo(full);
    }

    @Test
    void theResultsPushArrivesOnce_andAfterThePoints() throws Exception {
        device();
        CompletableFuture<Integer> pointsAtPush = new CompletableFuture<>();
        doAnswer(i -> pointsAtPush.complete(points())).when(pushDispatcher).dispatch(anyList(), any());

        // An event with outdated results: the stored ones count.
        events.publishEvent(new RaceResultFinalEvent(RACE, SessionCompleteEvent.SessionType.RACE,
            List.of(new DriverResult("HAM", 1, DriverStatus.CLASSIFIED)), false, null, 0));

        verify(pushDispatcher, timeout(10_000)).dispatch(anyList(),
            argThat(p -> p.body().equals("The points for the Test Grand Prix are ready. See how you scored.")));
        assertThat(pointsAtPush.get(10, TimeUnit.SECONDS)).isPositive();
        scoring.catchUp();
        verify(pushDispatcher, after(300).times(1)).dispatch(anyList(), any());
    }

    @Test
    void picksOfALeagueOf100_takeAFewQueries() {
        for (int i = 0; i < 99; i++) {
            UUID member = UUID.randomUUID();
            jdbc.update("INSERT INTO league_members (league_id, user_id) VALUES (?, ?)", league, member);
            predict(member, "VER", "NOR");
        }
        for (int i = 0; i < 50; i++) predict(UUID.randomUUID(), "NOR", "VER");   // not in this league
        Statistics stats = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        stats.clear();

        var body = (LeaguePicksController.PicksResponse) picks.picks(league, RACE, "RACE", player).getBody();

        assertThat(body.members()).hasSize(100).allSatisfy(m -> assertThat(m.picks()).hasSize(2));
        assertThat(stats.getPrepareStatementCount()).isLessThanOrEqualTo(12);
    }

    private int points() {
        return scores.findByUserIdAndLeagueId(player, league).stream().mapToInt(RaceScore::getTotalPoints).sum();
    }

    private int unscored() {
        return jdbc.queryForObject("SELECT count(*) FROM sessions WHERE scored_version < results_version", Integer.class);
    }

    private void device() {
        tokens.save(new DeviceToken(player, "tok", DeviceToken.Platform.FCM));
    }

    private void result(String driver, int position) {
        jdbc.update("INSERT INTO race_results (race_id, session_type, driver_code, finish_position, status) "
            + "VALUES (?, 'RACE', ?, ?, 'CLASSIFIED')", RACE, driver, position);
    }

    private void predict(UUID user, String... drivers) {
        UUID id = UUID.randomUUID();
        Timestamp early = Timestamp.from(Instant.now().minus(Duration.ofDays(1)));
        jdbc.update("INSERT INTO predictions (id, user_id, race_id, session_type, locked, submitted_at, updated_at) "
            + "VALUES (?, ?, ?, 'RACE', true, ?, ?)", id, user, RACE, early, early);
        for (int i = 0; i < drivers.length; i++) {
            jdbc.update("INSERT INTO prediction_entries (id, prediction_id, position, driver_code) VALUES (?, ?, ?, ?)",
                UUID.randomUUID(), id, i + 1, drivers[i]);
        }
    }
}
