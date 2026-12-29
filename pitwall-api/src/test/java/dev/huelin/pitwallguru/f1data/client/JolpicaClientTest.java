package dev.huelin.pitwallguru.f1data.client;

import dev.huelin.pitwallguru.f1data.client.F1ApiException;
import dev.huelin.pitwallguru.f1data.model.Session;
import com.github.tomakehurst.wiremock.WireMockServer;
import org.junit.jupiter.api.*;
import static com.github.tomakehurst.wiremock.client.WireMock.*;
import static org.assertj.core.api.Assertions.*;

class JolpicaClientTest {
    static WireMockServer wireMock = new WireMockServer(0);
    JolpicaClient client;

    @BeforeAll static void startWireMock() { wireMock.start(); }
    @AfterAll static void stopWireMock() { wireMock.stop(); }

    @BeforeEach void setUp() {
        wireMock.resetAll();
        client = new JolpicaClient("http://localhost:" + wireMock.port());
    }

    @Test
    void fetchCalendar_parsesRaceListCorrectly() {
        wireMock.stubFor(get(urlEqualTo("/ergast/f1/2025.json"))
            .willReturn(aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("""
                    {"MRData":{"RaceTable":{"season":"2025","Races":[
                        {"round":"1","raceName":"Bahrain Grand Prix",
                         "Circuit":{"circuitName":"Bahrain International Circuit",
                         "Location":{"country":"Bahrain"}},
                         "date":"2025-03-16","time":"15:00:00Z"}
                    ]}}}
                    """)));

        var races = client.fetchCalendar(2025);
        assertThat(races).hasSize(1);
        assertThat(races.get(0).raceName()).isEqualTo("Bahrain Grand Prix");
        assertThat(races.get(0).circuit().location().country()).isEqualTo("Bahrain");
        assertThat(races.get(0).isSprintWeekend()).isFalse();
    }

    @Test
    void fetchCalendar_detectsSprintWeekend() {
        wireMock.stubFor(get(urlEqualTo("/ergast/f1/2025.json"))
            .willReturn(aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("""
                    {"MRData":{"RaceTable":{"season":"2025","Races":[
                        {"round":"5","raceName":"Miami Grand Prix",
                         "Circuit":{"circuitName":"Miami International Autodrome",
                         "Location":{"country":"USA"}},
                         "date":"2025-05-04","time":"19:00:00Z",
                         "Sprint":{"date":"2025-05-03","time":"19:00:00Z"}}
                    ]}}}
                    """)));

        var races = client.fetchCalendar(2025);
        assertThat(races).hasSize(1);
        assertThat(races.get(0).isSprintWeekend()).isTrue();
    }

    @Test
    void fetchCalendar_returnsEmptyList_whenNoRaces() {
        wireMock.stubFor(get(urlEqualTo("/ergast/f1/2025.json"))
            .willReturn(aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("""
                    {"MRData":{"RaceTable":{"season":"2025","Races":[]}}}
                    """)));

        var races = client.fetchCalendar(2025);
        assertThat(races).isEmpty();
    }

    @Test
    void fetchRaceResults_returnsEmptyList_whenNoRaces() {
        wireMock.stubFor(get(urlEqualTo("/ergast/f1/2025/1/results.json"))
            .willReturn(aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("""
                    {"MRData":{"RaceTable":{"season":"2025","Races":[]}}}
                    """)));

        var results = client.fetchRaceResults(2025, 1);
        assertThat(results).isEmpty();
    }

    @Test
    void fetchCalendar_throwsF1ApiException_onServerError() {
        wireMock.stubFor(get(urlEqualTo("/ergast/f1/2025.json"))
            .willReturn(aResponse().withStatus(503)));

        assertThatThrownBy(() -> client.fetchCalendar(2025))
            .isInstanceOf(F1ApiException.class);
    }

    @Test
    void fetchRaceResults_parsesResultsCorrectly() {
        wireMock.stubFor(get(urlEqualTo("/ergast/f1/2025/1/results.json"))
            .willReturn(aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("""
                    {"MRData":{"RaceTable":{"Races":[
                        {"Results":[
                            {"position":"1","Driver":{"code":"VER"},"status":"Finished","FastestLap":{"rank":"1"}},
                            {"position":"2","Driver":{"code":"NOR"},"status":"Finished"}
                        ]}
                    ]}}}
                    """)));

        var results = client.fetchRaceResults(2025, 1);
        assertThat(results).hasSize(2);
        assertThat(results.get(0).driver().code()).isEqualTo("VER");
        assertThat(results.get(0).isFastestLap()).isTrue();
        assertThat(results.get(1).isFastestLap()).isFalse();
    }

    @Test
    void fetchCalendar_readsQualifyingAndSprintQualifyingTimes() {
        wireMock.stubFor(get(urlEqualTo("/ergast/f1/2026.json"))
            .willReturn(aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("""
                    {"MRData":{"RaceTable":{"season":"2026","Races":[
                      {"round":"2","raceName":"Chinese Grand Prix",
                       "Circuit":{"circuitName":"Shanghai International Circuit","Location":{"locality":"Shanghai","country":"China"}},
                       "date":"2026-03-15","time":"07:00:00Z",
                       "Qualifying":{"date":"2026-03-14","time":"07:00:00Z"},
                       "Sprint":{"date":"2026-03-14","time":"03:00:00Z"},
                       "SprintQualifying":{"date":"2026-03-13","time":"07:30:00Z"}}
                    ]}}}
                    """)));

        var race = client.fetchCalendar(2026).get(0);
        assertThat(race.circuit().location().locality()).isEqualTo("Shanghai");
        assertThat(race.qualifying().date()).isEqualTo("2026-03-14");
        assertThat(race.sprintShootoutSession().time()).isEqualTo("07:30:00Z");
    }

    @Test
    void fetchSessionResults_readsQualifyingAndSprint() {
        wireMock.stubFor(get(urlEqualTo("/ergast/f1/2026/2/qualifying.json"))
            .willReturn(aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("""
                    {"MRData":{"RaceTable":{"Races":[{"QualifyingResults":[
                        {"position":"1","Driver":{"code":"RUS"}}]}]}}}
                    """)));
        wireMock.stubFor(get(urlEqualTo("/ergast/f1/2026/2/sprint.json"))
            .willReturn(aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("""
                    {"MRData":{"RaceTable":{"Races":[{"SprintResults":[
                        {"position":"1","Driver":{"code":"ANT"},"status":"Finished"}]}]}}}
                    """)));

        assertThat(client.fetchSessionResults(2026, 2, Session.SessionType.QUALIFYING))
            .extracting(r -> r.driver().code()).containsExactly("RUS");
        assertThat(client.fetchSessionResults(2026, 2, Session.SessionType.SPRINT))
            .extracting(r -> r.driver().code()).containsExactly("ANT");
        assertThat(client.fetchSessionResults(2026, 2, Session.SessionType.SPRINT_SHOOTOUT)).isEmpty();
    }

    @Test
    void fetchDrivers_parsesTheEntryList() {
        wireMock.stubFor(get(urlEqualTo("/ergast/f1/2026/drivers.json?limit=100"))
            .willReturn(aResponse()
                .withHeader("Content-Type", "application/json")
                .withBody("""
                    {"MRData":{"DriverTable":{"season":"2026","Drivers":[
                        {"driverId":"russell","permanentNumber":"63","code":"RUS",
                         "givenName":"George","familyName":"Russell","nationality":"British"}]}}}
                    """)));

        var drivers = client.fetchDrivers(2026);
        assertThat(drivers).hasSize(1);
        assertThat(drivers.get(0).code()).isEqualTo("RUS");
        assertThat(drivers.get(0).permanentNumber()).isEqualTo("63");
    }

    private static void stubStandings(String table, String round, String rows) {
        String key = table.equals("driverstandings") ? "DriverStandings" : "ConstructorStandings";
        wireMock.stubFor(get(urlEqualTo("/ergast/f1/2026/" + table + ".json?limit=100"))
            .willReturn(aResponse().withHeader("Content-Type", "application/json").withBody(
                "{\"MRData\":{\"StandingsTable\":{\"season\":\"2026\",\"StandingsLists\":[{\"round\":\"" + round
                    + "\",\"" + key + "\":[" + rows + "]}]}}}")));
    }

    @Test
    void fetchStandings_readsBothTablesInOrder() {
        stubStandings("driverstandings", "24", """
            {"position":"1","Driver":{"code":"ANT"},"Constructors":[{"constructorId":"mercedes","name":"Mercedes"}]},
            {"position":"2","Driver":{"code":"NOR"},"Constructors":[{"constructorId":"mclaren","name":"McLaren"}]}
            """);
        stubStandings("constructorstandings", "24", """
            {"position":"1","Constructor":{"constructorId":"mercedes","name":"Mercedes"}},
            {"position":"2","Constructor":{"constructorId":"ferrari","name":"Ferrari"}}
            """);

        var st = client.fetchStandings(2026).orElseThrow();
        assertThat(st.round()).isEqualTo(24);
        assertThat(st.drivers()).extracting(F1Feed.DriverTeam::code).containsExactly("ANT", "NOR");
        assertThat(st.drivers().get(1).team()).isEqualTo("McLaren");
        assertThat(st.constructors()).containsExactly("Mercedes", "Ferrari");
    }

    @Test
    void fetchStandings_emptyWhenTheTablesAreFromDifferentRounds() {
        stubStandings("driverstandings", "24", "{\"position\":\"1\",\"Driver\":{\"code\":\"ANT\"}}");
        stubStandings("constructorstandings", "23", "{\"position\":\"1\",\"Constructor\":{\"name\":\"Mercedes\"}}");
        assertThat(client.fetchStandings(2026)).isEmpty();
    }

    @Test
    void fetchStandings_emptyBeforeTheSeasonStarts() {
        wireMock.stubFor(get(urlPathMatching("/ergast/f1/2026/.*")).willReturn(aResponse()
            .withHeader("Content-Type", "application/json")
            .withBody("{\"MRData\":{\"StandingsTable\":{\"season\":\"2026\",\"StandingsLists\":[]}}}")));
        assertThat(client.fetchStandings(2026)).isEmpty();
    }
}
