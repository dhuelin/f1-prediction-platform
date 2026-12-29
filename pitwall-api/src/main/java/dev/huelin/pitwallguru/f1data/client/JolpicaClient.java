package dev.huelin.pitwallguru.f1data.client;

import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaDriverDto;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaRaceDto;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaResponseDto;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaResultDto;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaResultResponseDto;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaStandingsDto;
import dev.huelin.pitwallguru.f1data.model.Session;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.util.Collections;
import java.util.List;

public class JolpicaClient implements F1Feed {
    private final RestClient restClient;

    public JolpicaClient(String baseUrl) {
        // Bounded so a hanging upstream cannot pile up poller or request threads.
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3_000);
        factory.setReadTimeout(10_000);
        this.restClient = RestClient.builder().baseUrl(baseUrl).requestFactory(factory).build();
    }

    @Override
    public List<JolpicaRaceDto> fetchCalendar(int season) {
        var response = restClient.get()
            .uri("/ergast/f1/{season}.json", season)
            .retrieve()
            .onStatus(HttpStatusCode::isError, (req, resp) -> { throw new F1ApiException("F1 API error: " + resp.getStatusCode(), null); })
            .body(JolpicaResponseDto.class);
        if (response == null || response.mrData().raceTable().races() == null) {
            return Collections.emptyList();
        }
        return response.mrData().raceTable().races();
    }

    @Override
    public List<JolpicaDriverDto> fetchDrivers(int season) {
        var response = restClient.get()
            .uri("/ergast/f1/{season}/drivers.json?limit=100", season)
            .retrieve()
            .onStatus(HttpStatusCode::isError, (req, resp) -> { throw new F1ApiException("F1 API error: " + resp.getStatusCode(), null); })
            .body(JolpicaDriverDto.Response.class);
        if (response == null || response.mrData() == null || response.mrData().driverTable() == null
                || response.mrData().driverTable().drivers() == null) {
            return Collections.emptyList();
        }
        return response.mrData().driverTable().drivers();
    }

    /**
     * Jolpica publishes race, sprint and qualifying results. Sprint qualifying
     * (SPRINT_SHOOTOUT) has no results endpoint, so it is always empty here.
     */
    @Override
    public List<JolpicaResultDto> fetchSessionResults(int season, int round, Session.SessionType type) {
        String path = switch (type) {
            case RACE -> "results";
            case SPRINT -> "sprint";
            case QUALIFYING -> "qualifying";
            case SPRINT_SHOOTOUT -> null;
        };
        if (path == null) return Collections.emptyList();
        var response = restClient.get()
            .uri("/ergast/f1/{season}/{round}/" + path + ".json", season, round)
            .retrieve()
            .onStatus(HttpStatusCode::isError, (req, resp) -> { throw new F1ApiException("F1 API error: " + resp.getStatusCode(), null); })
            .body(JolpicaResultResponseDto.class);
        if (response == null || response.mrData() == null || response.mrData().raceTable() == null) {
            return Collections.emptyList();
        }
        var races = response.mrData().raceTable().races();
        if (races == null || races.isEmpty()) return Collections.emptyList();
        var race = races.get(0);
        List<JolpicaResultDto> results = switch (type) {
            case RACE -> race.results();
            case SPRINT -> race.sprintResults();
            default -> race.qualifyingResults();
        };
        return results != null ? results : Collections.emptyList();
    }

    /**
     * Both official championship tables. Empty when the season has no standings
     * yet or the two tables are from different rounds (published one after the other).
     */
    @Override
    public java.util.Optional<Standings> fetchStandings(int season) {
        JolpicaStandingsDto.StandingsList d = standings(season, "driverstandings");
        JolpicaStandingsDto.StandingsList c = standings(season, "constructorstandings");
        if (d == null || c == null || d.drivers() == null || c.constructors() == null
                || d.round() == null || !d.round().equals(c.round())) {
            return java.util.Optional.empty();
        }
        List<DriverTeam> drivers = d.drivers().stream()
            .filter(r -> r.driver() != null && r.driver().code() != null)
            .map(r -> new DriverTeam(r.driver().code(),
                r.constructors() == null || r.constructors().isEmpty() ? null
                    : r.constructors().get(r.constructors().size() - 1).name()))
            .toList();
        List<String> constructors = c.constructors().stream()
            .filter(r -> r.constructor() != null && r.constructor().name() != null)
            .map(r -> r.constructor().name())
            .toList();
        return java.util.Optional.of(new Standings(Integer.parseInt(d.round()), drivers, constructors));
    }

    private JolpicaStandingsDto.StandingsList standings(int season, String table) {
        JolpicaStandingsDto response = restClient.get()
            .uri("/ergast/f1/{season}/{table}.json?limit=100", season, table)
            .retrieve()
            .onStatus(HttpStatusCode::isError, (req, resp) -> { throw new F1ApiException("F1 API error: " + resp.getStatusCode(), null); })
            .body(JolpicaStandingsDto.class);
        return response == null ? null : response.list();
    }
}
