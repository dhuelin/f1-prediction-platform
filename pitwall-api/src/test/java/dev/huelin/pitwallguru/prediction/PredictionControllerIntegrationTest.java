package dev.huelin.pitwallguru.prediction;

import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.prediction.repository.PredictionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
// The edge filter (JWT -> X-User-Id) runs in front of the app in production;
// these tests call the controllers as it would, with X-User-Id already set.
// EdgeFilterTest covers the filter itself.
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers
class PredictionControllerIntegrationTest {

    @Container
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }
    @MockitoBean F1DataClient f1DataClient;

    @Autowired MockMvc mockMvc;
    @Autowired PredictionRepository predictionRepository;

    private final UUID userId = UUID.randomUUID();
    private final String raceId = "2026-01";

    @BeforeEach
    void setUp() {
        predictionRepository.deleteAll();
        Mockito.when(f1DataClient.seasonDrivers(Mockito.anyInt())).thenReturn(new F1DataClient.Lineup(2027, java.util.List.of(
            new F1DataClient.DriverOption("NOR", "Lando Norris", "McLaren"),
            new F1DataClient.DriverOption("VER", "Max Verstappen", "Red Bull"),
            new F1DataClient.DriverOption("LEC", "Charles Leclerc", "Ferrari"))));
    }

    @Test
    void submit_withValidRequest_returns201() throws Exception {
        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.locked").value(false))
            .andExpect(jsonPath("$.rankedDriverCodes[0]").value("VER"));
    }

    @Test
    void mine_returnsTheSeasonInOneRequest_withExactPicks() throws Exception {
        for (String race : new String[] {"2026-02", "2026-01", "2025-24"}) {
            mockMvc.perform(post("/predictions/" + race)
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("X-User-Id", userId.toString())
                    .content("""
                        {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                        """))
                .andExpect(status().isCreated());
        }
        // Two picks in their place, one a place off, the others not classified.
        Mockito.when(f1DataClient.finishPositions(2026)).thenReturn(java.util.Map.of(
            new F1DataClient.SessionKey("2026-01", "RACE"), java.util.Map.of("VER", 1, "LEC", 3, "NOR", 5)));

        mockMvc.perform(get("/predictions/mine?season=2026").header("X-User-Id", userId.toString()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].raceId").value("2026-01"))
            .andExpect(jsonPath("$[0].sessionType").value("RACE"))
            .andExpect(jsonPath("$[0].rankedDriverCodes[1]").value("HAM"))
            .andExpect(jsonPath("$[0].exact").value(2))
            .andExpect(jsonPath("$[1].raceId").value("2026-02"))
            .andExpect(jsonPath("$[1].exact").value(org.hamcrest.Matchers.nullValue()));

        mockMvc.perform(get("/predictions/mine?season=2026").header("X-User-Id", UUID.randomUUID().toString()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void submit_duplicate_returns409() throws Exception {
        String body = """
            {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
            """;
        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content(body))
            .andExpect(status().isCreated());
        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content(body))
            .andExpect(status().isConflict());
    }

    @Test
    void update_replacesPrediction() throws Exception {
        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isCreated());

        mockMvc.perform(put("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["HAM","VER","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.rankedDriverCodes[0]").value("HAM"));
    }

    @Test
    void update_notFound_returns404() throws Exception {
        mockMvc.perform(put("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isNotFound());
    }

    @Test
    void submitBet_withValidPrediction_returns201() throws Exception {
        // First create prediction
        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isCreated());

        // Then submit bet
        mockMvc.perform(post("/predictions/" + raceId + "/bets")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"betType":"FASTEST_LAP","stake":50,"betValue":"VER"}
                    """))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.betType").value("FASTEST_LAP"))
            .andExpect(jsonPath("$.stake").value(50));
    }

    @Test
    void submitBet_noPrediction_returns404() throws Exception {
        mockMvc.perform(post("/predictions/" + raceId + "/bets")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"betType":"FASTEST_LAP","stake":50,"betValue":"VER"}
                    """))
            .andExpect(status().isNotFound());
    }

    @Test
    void submitBet_invalidBetType_returns400() throws Exception {
        // First create prediction
        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isCreated());

        // Submit bet with invalid type
        mockMvc.perform(post("/predictions/" + raceId + "/bets")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"betType":"INVALID_TYPE","stake":50,"betValue":"VER"}
                    """))
            .andExpect(status().isBadRequest());
    }

    @Test
    void submitBet_onLockedPrediction_returns409() throws Exception {
        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isCreated());

        predictionRepository.findByRaceId(raceId).forEach(p -> {
            p.setLocked(true);
            predictionRepository.save(p);
        });

        mockMvc.perform(post("/predictions/" + raceId + "/bets")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"betType":"FASTEST_LAP","stake":50,"betValue":"VER"}
                    """))
            .andExpect(status().isConflict());
    }

    @Test
    void submit_missingUserIdHeader_returns400() throws Exception {
        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isBadRequest());
    }

    @Test
    void submit_invalidRaceIdFormat_returns400() throws Exception {
        // raceId contains characters outside [A-Z0-9_-] — should be rejected by @Pattern
        mockMvc.perform(post("/predictions/race@2026!invalid")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isBadRequest());
    }

    @Test
    void submit_beforeDeadline_isAllowed() throws Exception {
        Mockito.when(f1DataClient.getPredictionDeadline(raceId, "RACE"))
            .thenReturn(Instant.now().plusSeconds(3600));

        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isCreated());
    }

    @Test
    void submit_afterDeadline_returns409() throws Exception {
        Mockito.when(f1DataClient.getPredictionDeadline(raceId, "RACE"))
            .thenReturn(Instant.now().minusSeconds(1));

        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isConflict());
    }

    @Test
    void update_afterDeadline_returns409() throws Exception {
        // First submit before deadline
        Mockito.when(f1DataClient.getPredictionDeadline(raceId, "RACE")).thenReturn(null); // no deadline
        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isCreated());

        // Now deadline has passed
        Mockito.when(f1DataClient.getPredictionDeadline(raceId, "RACE"))
            .thenReturn(Instant.now().minusSeconds(1));

        mockMvc.perform(put("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["HAM","VER","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isConflict());
    }

    @Test
    void submit_deadlineNull_failsOpen() throws Exception {
        Mockito.when(f1DataClient.getPredictionDeadline(raceId, "RACE")).thenReturn(null);

        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isCreated());
    }

    @Test
    void lockedPrediction_rejectsUpdate() throws Exception {
        // Submit prediction
        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isCreated());

        // Lock it manually
        predictionRepository.findByRaceId(raceId).forEach(p -> {
            p.setLocked(true);
            predictionRepository.save(p);
        });

        // Update should fail with 409
        mockMvc.perform(put("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["HAM","VER","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isConflict());
    }

    // #168 — locked predictions of every user must not be readable over HTTP;
    // scoring reads them in-process through PredictionDirectory.
    @Test
    void internalAllPredictions_isNotExposed() throws Exception {
        mockMvc.perform(get("/predictions/BAHRAIN_2027/internal/all")
                .header("X-User-Id", userId.toString()))
            .andExpect(status().isNotFound());
    }

    private void submitRanking() throws Exception {
        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["VER","HAM","LEC","NOR","PIA","RUS","ALO","SAI","GAS","HUL"]}
                    """))
            .andExpect(status().isCreated());
    }

    @Test
    void replaceBets_twice_keepsOnlyTheLatestSet() throws Exception {
        submitRanking();
        mockMvc.perform(put("/predictions/" + raceId + "/bets")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"bets":[
                      {"betType":"FASTEST_LAP","stake":10,"betValue":"ver"},
                      {"betType":"DNF_DSQ_DNS","stake":5,"betValue":"HAM"},
                      {"betType":"DNF_DSQ_DNS","stake":5,"betValue":"ALO"},
                      {"betType":"SC_DEPLOYED","stake":10,"betValue":"yes"}
                    ]}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(4))
            .andExpect(jsonPath("$[0].betValue").value("VER"))
            .andExpect(jsonPath("$[3].betValue").value("true"));

        mockMvc.perform(put("/predictions/" + raceId + "/bets")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"bets":[{"betType":"SC_COUNT","stake":20,"betValue":"2"}]}
                    """))
            .andExpect(status().isOk());

        mockMvc.perform(get("/predictions/" + raceId + "/bets")
                .header("X-User-Id", userId.toString()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].betType").value("SC_COUNT"))
            .andExpect(jsonPath("$[0].stake").value(20));
    }

    @Test
    void replaceBets_invalidBet_returns422WithMessage_andKeepsOldBets() throws Exception {
        submitRanking();
        mockMvc.perform(put("/predictions/" + raceId + "/bets")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"bets":[{"betType":"FASTEST_LAP","stake":10,"betValue":"VER"}]}
                    """))
            .andExpect(status().isOk());

        mockMvc.perform(put("/predictions/" + raceId + "/bets")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"bets":[
                      {"betType":"FASTEST_LAP","stake":10,"betValue":"LEC"},
                      {"betType":"SC_COUNT","stake":10,"betValue":"lots"}
                    ]}
                    """))
            .andExpect(status().isUnprocessableEntity())
            .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.startsWith("Safety car count")));

        mockMvc.perform(get("/predictions/" + raceId + "/bets")
                .header("X-User-Id", userId.toString()))
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].betValue").value("VER"));
    }

    @Test
    void replaceBets_emptyList_removesAllBets() throws Exception {
        submitRanking();
        mockMvc.perform(put("/predictions/" + raceId + "/bets")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"bets":[{"betType":"FASTEST_LAP","stake":10,"betValue":"VER"}]}
                    """))
            .andExpect(status().isOk());
        mockMvc.perform(put("/predictions/" + raceId + "/bets")
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("{\"bets\":[]}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(0));
    }

    // ── Season picks (#216) ───────────────────────────────────────────────

    @Test
    void seasonPicks_saveThenRead() throws Exception {
        int season = java.time.Year.now().getValue() + 1;
        mockMvc.perform(get("/predictions/season/" + season).header("X-User-Id", userId.toString()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.drivers").isEmpty())
            .andExpect(jsonPath("$.locked").value(false));

        mockMvc.perform(put("/predictions/season/" + season)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"drivers":["NOR","VER","LEC"],"constructors":["McLaren","Ferrari","Red Bull"]}
                    """))
            .andExpect(status().isOk());

        mockMvc.perform(get("/predictions/season/" + season).header("X-User-Id", userId.toString()))
            .andExpect(jsonPath("$.drivers[0]").value("NOR"))
            .andExpect(jsonPath("$.constructors[2]").value("Red Bull"));
    }

    @Test
    void seasonPicks_afterTheOpenersQualifying_returns409() throws Exception {
        int season = java.time.Year.now().getValue() + 1;
        Mockito.when(f1DataClient.getPredictionDeadline(season + "-01", "RACE"))
            .thenReturn(Instant.now().minusSeconds(60));
        mockMvc.perform(put("/predictions/season/" + season)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"drivers":["NOR","VER","LEC"],"constructors":["McLaren","Ferrari","Red Bull"]}
                    """))
            .andExpect(status().isConflict());
    }

    @Test
    void seasonPicks_needThreeOfEach() throws Exception {
        int season = java.time.Year.now().getValue() + 1;
        mockMvc.perform(put("/predictions/season/" + season)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"drivers":["NOR","VER"],"constructors":["McLaren","Ferrari","Red Bull"]}
                    """))
            .andExpect(status().isBadRequest());
    }

    @Test
    void submit_withTheSameDriverTwice_isRefused() throws Exception {
        mockMvc.perform(post("/predictions/" + raceId)
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-User-Id", userId.toString())
                .content("""
                    {"rankedDriverCodes":["VER","VER","VER"]}
                    """))
            .andExpect(status().isUnprocessableEntity());
        assertThat(predictionRepository.count()).isZero();
    }
}
