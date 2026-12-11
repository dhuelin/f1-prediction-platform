package com.f1predict.f1data.client;

import com.f1predict.f1data.dto.jolpica.JolpicaDriverDto;
import com.f1predict.f1data.dto.jolpica.JolpicaRaceDto;
import com.f1predict.f1data.dto.jolpica.JolpicaResultDto;
import com.f1predict.f1data.model.Session;

import java.util.List;

/**
 * Where the app gets the season's calendar, drivers and session results.
 *
 * Live: {@link JolpicaClient}. In a season simulation (pitwall.sim.enabled):
 * {@code com.f1predict.sim.ReplayF1Feed}, which replays a recorded season and only
 * reveals a session's results once the simulated clock has passed it. Every
 * consumer goes through this interface, so a replayed season runs the same code
 * as a real one.
 */
public interface F1Feed {

    List<JolpicaRaceDto> fetchCalendar(int season);

    List<JolpicaDriverDto> fetchDrivers(int season);

    /** Classified results of one session, or an empty list while they are not published. */
    List<JolpicaResultDto> fetchSessionResults(int season, int round, Session.SessionType type);

    /** Final race results (the amendment check compares these with what is stored). */
    default List<JolpicaResultDto> fetchRaceResults(int season, int round) {
        return fetchSessionResults(season, round, Session.SessionType.RACE);
    }
}
