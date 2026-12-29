package dev.huelin.pitwallguru.scoring.service;

import dev.huelin.pitwallguru.scoring.dto.StandingEntry;
import dev.huelin.pitwallguru.scoring.model.LeagueStanding;
import dev.huelin.pitwallguru.scoring.model.RaceScore;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class StandingsReaderTest {

    private final UUID ann = UUID.randomUUID();
    private final UUID ben = UUID.randomUUID();
    private final UUID cat = UUID.randomUUID();

    @Test
    void nothingScored_leavesBothEmpty() {
        assertThat(StandingsReader.withLastRound(List.of(standing(ann, 7, 1)), List.of(), Map.of()))
            .containsExactly(new StandingEntry(ann, 7, 1, 0, null, null));
    }

    @Test
    void firstRound_hasPointsButNoChange() {
        var entries = StandingsReader.withLastRound(
            List.of(standing(ann, 20, 1), standing(ben, 10, 2)),
            List.of(score(ann, "2026-01", "RACE", 20), score(ben, "2026-01", "RACE", 10)),
            Map.of());
        assertThat(entries).extracting(StandingEntry::lastRoundPoints).containsExactly(20, 10);
        assertThat(entries).extracting(StandingEntry::rankChange).containsOnlyNulls();
    }

    @Test
    void sprintAndRaceCountTogether_andPlacesMove() {
        // Before round 10: ben 30, cat 25, ann 20.
        var entries = StandingsReader.withLastRound(
            List.of(standing(ann, 40, 1), standing(ben, 32, 2), standing(cat, 25, 3)),
            List.of(
                score(ann, "2026-09", "RACE", 20), score(ben, "2026-09", "RACE", 30), score(cat, "2026-09", "RACE", 25),
                score(ann, "2026-10", "SPRINT", 5), score(ann, "2026-10", "RACE", 15), score(ben, "2026-10", "RACE", 2)),
            Map.of());
        assertThat(entries).extracting(StandingEntry::lastRoundPoints).containsExactly(20, 2, null);
        assertThat(entries).extracting(StandingEntry::rankChange).containsExactly(2, -1, -1);
    }

    @Test
    void tiesShareARank_beforeAndAfter() {
        // Before round 2 both were level in first place.
        var entries = StandingsReader.withLastRound(
            List.of(standing(ann, 15, 1), standing(ben, 10, 2)),
            List.of(score(ann, "2026-01", "RACE", 10), score(ben, "2026-01", "RACE", 10),
                score(ann, "2026-02", "RACE", 5), score(ben, "2026-02", "RACE", 0)),
            Map.of());
        assertThat(entries).extracting(StandingEntry::rankChange).containsExactly(0, -1);
    }

    @Test
    void cancelledRoundIsSkipped_andALateJoinerHasNoChange() {
        RaceScore cancelled = score(ann, "2026-03", "RACE", 0);
        cancelled.setCancelled(true);
        var entries = StandingsReader.withLastRound(
            List.of(standing(ann, 18, 1), standing(cat, 12, 2)),
            List.of(score(ann, "2026-01", "RACE", 10), score(ann, "2026-02", "RACE", 8), cancelled),
            Map.of(ann, 0, cat, 5));
        assertThat(entries).containsExactly(
            new StandingEntry(ann, 18, 1, 0, 8, 0),
            new StandingEntry(cat, 12, 2, 5, null, null));
    }

    @Test
    void aJoinersCatchUpPoints_moveNobody() {
        // cat joined after round 2 with 15 catch-up points, between ann and ben.
        var entries = StandingsReader.withLastRound(
            List.of(standing(ann, 20, 1), standing(cat, 15, 2), standing(ben, 12, 3)),
            List.of(score(ann, "2026-01", "RACE", 10), score(ben, "2026-01", "RACE", 8),
                score(ann, "2026-02", "RACE", 10), score(ben, "2026-02", "RACE", 4)),
            Map.of());
        assertThat(entries).extracting(StandingEntry::rankChange).containsExactly(0, null, 0);
    }

    private static LeagueStanding standing(UUID user, int points, int rank) {
        LeagueStanding s = new LeagueStanding();
        s.setUserId(user);
        s.setTotalPoints(points);
        s.setRank(rank);
        return s;
    }

    private static RaceScore score(UUID user, String raceId, String session, int points) {
        RaceScore s = new RaceScore();
        s.setUserId(user);
        s.setRaceId(raceId);
        s.setSessionType(session);
        s.setTotalPoints(points);
        return s;
    }
}
