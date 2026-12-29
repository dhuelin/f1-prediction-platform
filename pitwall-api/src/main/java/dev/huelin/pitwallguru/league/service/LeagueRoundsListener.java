package dev.huelin.pitwallguru.league.service;

import dev.huelin.pitwallguru.f1data.api.RaceIdsChangedEvent;
import dev.huelin.pitwallguru.league.model.ScoringConfig;
import dev.huelin.pitwallguru.league.repository.ScoringConfigRepository;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

/**
 * League rules start at a round of a season. When rounds are renumbered (#374)
 * they keep starting at the same race, or at the next one if that race is gone.
 * Rules from round 1 stay there: they are the season's rules, not one race's.
 */
@Component
public class LeagueRoundsListener {

    private final ScoringConfigRepository configs;

    public LeagueRoundsListener(ScoringConfigRepository configs) {
        this.configs = configs;
    }

    @EventListener
    public void onRaceIdsChanged(RaceIdsChangedEvent event) {
        TreeMap<Integer, Integer> rounds = new TreeMap<>(event.rounds());
        Map<UUID, Map<Integer, ScoringConfig>> byLeague = new HashMap<>();
        // Oldest first, so of two versions that end up on one round the later one stays.
        List<ScoringConfig> season = configs.findByEffectiveFromSeasonOrderByEffectiveFromRaceAsc(event.season());
        for (ScoringConfig c : season) {
            int from = c.getEffectiveFromRace();
            // The earliest of the races they cover: the first one may have been postponed.
            int to = from <= 1 ? from
                : rounds.tailMap(from, true).values().stream().min(Integer::compare).orElse(from);
            ScoringConfig replaced = byLeague.computeIfAbsent(c.getLeagueId(), id -> new HashMap<>()).put(to, c);
            if (replaced != null) configs.delete(replaced);
        }
        // Through free negative rounds first: a league's rounds are unique.
        byLeague.values().forEach(m -> m.forEach((to, c) -> c.setEffectiveFromRace(-to)));
        configs.flush();
        byLeague.values().forEach(m -> m.forEach((to, c) -> c.setEffectiveFromRace(to)));
        configs.flush();
    }
}
