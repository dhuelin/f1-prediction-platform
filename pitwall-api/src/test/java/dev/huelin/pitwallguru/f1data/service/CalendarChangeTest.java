package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.f1data.client.JolpicaClient;
import dev.huelin.pitwallguru.f1data.client.OpenF1Client;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaRaceDto;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaRaceDto.SprintInfo;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1MeetingDto;
import dev.huelin.pitwallguru.f1data.dto.openf1.OpenF1SessionDto;
import dev.huelin.pitwallguru.f1data.model.Race;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import dev.huelin.pitwallguru.f1data.repository.SessionRepository;
import dev.huelin.pitwallguru.league.model.ScoringConfig;
import dev.huelin.pitwallguru.league.repository.ScoringConfigRepository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

/** A season before Jolpica has it (#367), and rounds that move once it does (#374). */
@SpringBootTest
@Testcontainers
class CalendarChangeTest {

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void overrideDataSourceProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @MockitoBean OpenF1Client openF1Client;
    @MockitoBean SimpMessagingTemplate simpMessagingTemplate;
    @MockitoBean JolpicaClient jolpica;

    @Autowired RaceCalendarService calendar;
    @Autowired RaceRepository races;
    @Autowired SessionRepository sessions;
    @Autowired ScoringConfigRepository configs;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper json;

    private final UUID player = UUID.randomUUID();

    @BeforeEach
    @AfterEach
    void clear() {
        jdbc.execute("TRUNCATE predictions, prediction_reminders, race_results, sessions, races, scoring_configs CASCADE");
    }

    // --- a small season: five races, a week apart ---

    private static JolpicaRaceDto race(String name, String date) {
        return new JolpicaRaceDto("0", name + " Grand Prix",
            new JolpicaRaceDto.Circuit(name + " Circuit", new JolpicaRaceDto.Circuit.Location(name, name)),
            date, "13:00:00Z", null, new SprintInfo(date, "10:00:00Z"), null, null);
    }

    private static final JolpicaRaceDto A = race("Austria", "2031-03-02");
    private static final JolpicaRaceDto B = race("Bahrain", "2031-03-09");
    private static final JolpicaRaceDto C = race("Canada", "2031-03-16");
    private static final JolpicaRaceDto D = race("Denmark", "2031-03-23");
    private static final JolpicaRaceDto E = race("Estonia", "2031-03-30");

    private void sync(JolpicaRaceDto... order) {
        List<JolpicaRaceDto> rounds = new ArrayList<>();
        for (JolpicaRaceDto r : order) {
            rounds.add(new JolpicaRaceDto(String.valueOf(rounds.size() + 1), r.raceName(), r.circuit(),
                r.date(), r.time(), null, r.qualifying(), null, null));
        }
        when(jolpica.fetchCalendar(2031)).thenReturn(rounds);
        calendar.syncCalendar(2031);
    }

    private void predict(String raceId) {
        jdbc.update("INSERT INTO predictions (id, user_id, race_id, session_type) VALUES (?, ?, ?, 'RACE')",
            UUID.randomUUID(), player, raceId);
    }

    /** Race name by the id the prediction is stored under. */
    private List<String> predictedRaces() {
        return jdbc.queryForList(
            "SELECT r.race_name FROM predictions p JOIN races r ON r.id = p.race_id ORDER BY r.round", String.class);
    }

    private List<String> calendarNow() {
        return races.findBySeason(2031).stream()
            .sorted(java.util.Comparator.comparingInt(Race::getRound))
            .map(r -> r.getId() + " " + r.getCountry()).toList();
    }

    @Test
    void cancelledRace_laterPredictionsFollowTheirRace_andItsOwnReturnWithIt() {
        sync(A, B, C, D, E);
        predict("2031-02");
        predict("2031-03");
        jdbc.update("INSERT INTO prediction_reminders (race_id, session_type, sent_at) VALUES ('2031-03', 'RACE', now())");

        sync(A, C, D, E);

        assertThat(calendarNow()).containsExactly("2031-01 Austria", "2031-02 Canada", "2031-03 Denmark", "2031-04 Estonia");
        assertThat(predictedRaces()).containsExactly("Canada Grand Prix");
        assertThat(jdbc.queryForObject("SELECT race_id FROM prediction_reminders", String.class)).isEqualTo("2031-02");
        assertThat(sessions.findByRaceId("2031-02")).extracting(Session::getScheduledAt)
            .contains(Instant.parse("2031-03-16T13:00:00Z"));
        assertThat(sessions.count()).isEqualTo(8);

        sync(A, B, C, D, E);

        assertThat(predictedRaces()).containsExactly("Bahrain Grand Prix", "Canada Grand Prix");
        assertThat(races.count()).isEqualTo(5);
    }

    @Test
    void racesThatSwapPlaces_keepTheirPredictions() {
        sync(A, B, C);
        predict("2031-01");
        predict("2031-03");

        sync(C, B, A);

        assertThat(calendarNow()).containsExactly("2031-01 Canada", "2031-02 Bahrain", "2031-03 Austria");
        assertThat(predictedRaces()).containsExactly("Canada Grand Prix", "Austria Grand Prix");
    }

    @Test
    void addedRace_leagueRulesKeepStartingAtTheSameRace() {
        sync(A, C, D);
        UUID league = UUID.randomUUID();
        jdbc.update("INSERT INTO leagues (id, name, admin_user_id) VALUES (?, ?, ?)", league, "Calendar change", player);
        for (int round : new int[] {1, 2}) {
            ScoringConfig c = new ScoringConfig();
            c.setLeagueId(league);
            c.setEffectiveFromSeason(2031);
            c.setEffectiveFromRace(round);
            configs.save(c);
        }

        sync(A, B, C, D);

        assertThat(configs.findByEffectiveFromSeasonOrderByEffectiveFromRaceAsc(2031))
            .extracting(ScoringConfig::getEffectiveFromRace).containsExactly(1, 3);
    }

    @Test
    void postponedRace_doesNotTakeTheLeaguesNewRulesAlong() {
        sync(A, B, C, D);
        UUID league = UUID.randomUUID();
        jdbc.update("INSERT INTO leagues (id, name, admin_user_id) VALUES (?, ?, ?)", league, "Postponed", player);
        ScoringConfig c = new ScoringConfig();
        c.setLeagueId(league);
        c.setEffectiveFromSeason(2031);
        c.setEffectiveFromRace(2);
        configs.save(c);

        sync(A, C, D, race("Bahrain", "2031-10-05"));

        assertThat(configs.findByEffectiveFromSeasonOrderByEffectiveFromRaceAsc(2031))
            .extracting(ScoringConfig::getEffectiveFromRace).containsExactly(2);
    }

    /** What the old sync left behind when a race was cancelled: the last race twice, one with the results. */
    @Test
    void leftoverRow_isRemoved_andTheRowWithResultsStays() {
        sync(A, C, D, E);
        jdbc.update("INSERT INTO races (id, season, round, race_name, circuit_name, country, race_date) "
            + "SELECT '2031-05', season, 5, race_name, circuit_name, country, race_date FROM races WHERE id = '2031-04'");
        // Postgres returns updated rows last, so the leftover comes first.
        jdbc.update("UPDATE races SET city = city WHERE id = '2031-04'");
        jdbc.update("INSERT INTO race_results (race_id, session_type, driver_code, finish_position, status) "
            + "VALUES ('2031-04', 'RACE', 'VER', 1, 'CLASSIFIED')");
        predict("2031-04");

        sync(A, C, D, E);

        assertThat(calendarNow()).containsExactly("2031-01 Austria", "2031-02 Canada", "2031-03 Denmark", "2031-04 Estonia");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM race_results WHERE race_id = '2031-04'", Integer.class)).isEqualTo(1);
        assertThat(predictedRaces()).containsExactly("Estonia Grand Prix");
    }

    @Test
    void aFeedThatLostMostRaces_changesNothing() {
        sync(A, B, C, D, E);
        predict("2031-05");

        sync(E);

        assertThat(races.count()).isEqualTo(5);
        assertThat(predictedRaces()).containsExactly("Estonia Grand Prix");
    }

    // --- 2027 as OpenF1 published it in December 2026 ---

    private <T> List<T> sample(String file, TypeReference<List<T>> type) throws IOException {
        return json.readValue(getClass().getResourceAsStream("/openf1/" + file), type);
    }

    @Test
    void openF1FillsTheSeason_andJolpicaTakesOverWithTheSameIds() throws IOException {
        when(openF1Client.fetchMeetings(2027)).thenReturn(sample("meetings-2027.json", new TypeReference<List<OpenF1MeetingDto>>() {}));
        when(openF1Client.fetchSessions(2027)).thenReturn(sample("sessions-2027.json", new TypeReference<List<OpenF1SessionDto>>() {}));
        when(jolpica.fetchCalendar(2027)).thenReturn(List.of());

        calendar.syncCalendar(2027);

        assertThat(races.findBySeason(2027)).hasSize(24);
        Race opener = races.findById("2027-01").orElseThrow();
        assertThat(opener.getRaceName()).isEqualTo("Bahrain Grand Prix");
        assertThat(opener.isSprintWeekend()).isTrue();
        assertThat(opener.getRaceDate()).isEqualTo(Instant.parse("2027-03-14T15:00:00Z"));
        assertThat(opener.getQualifyingDeadline()).isEqualTo(Instant.parse("2027-03-13T16:00:00Z"));
        assertThat(sessions.findByRaceIdAndSessionType("2027-01", Session.SessionType.SPRINT_SHOOTOUT))
            .extracting(Session::getScheduledAt).containsExactly(Instant.parse("2027-03-12T15:30:00Z"));
        assertThat(races.findById("2027-10").orElseThrow().getCountry()).isEqualTo("UK");
        assertThat(races.findById("2027-02").orElseThrow().isSprintWeekend()).isFalse();
        predict("2027-10");

        // Jolpica's own circuit names, and a season without the third race.
        List<JolpicaRaceDto> official = new ArrayList<>();
        Map<String, String> renamed = Map.of("Silverstone", "Silverstone Circuit", "Sakhir", "Bahrain International Circuit");
        for (Race r : races.findBySeason(2027).stream().sorted(java.util.Comparator.comparingInt(Race::getRound)).toList()) {
            if (r.getRound() == 3) continue;
            String[] at = r.getRaceDate().toString().split("T");
            String[] quali = r.getQualifyingDeadline().toString().split("T");
            official.add(new JolpicaRaceDto(String.valueOf(official.size() + 1), r.getRaceName(),
                new JolpicaRaceDto.Circuit(renamed.getOrDefault(r.getCircuitName(), r.getCircuitName() + " Ring"),
                    new JolpicaRaceDto.Circuit.Location(r.getCity(), r.getCountry())),
                at[0], at[1], null, new SprintInfo(quali[0], quali[1]), null, null));
        }
        when(jolpica.fetchCalendar(2027)).thenReturn(official);

        calendar.syncCalendar(2027);

        assertThat(races.findBySeason(2027)).hasSize(23);
        assertThat(races.findById("2027-01").orElseThrow().getCircuitName()).isEqualTo("Bahrain International Circuit");
        assertThat(predictedRaces()).containsExactly("British Grand Prix");
        assertThat(jdbc.queryForObject("SELECT race_id FROM predictions", String.class)).isEqualTo("2027-09");
    }
}
