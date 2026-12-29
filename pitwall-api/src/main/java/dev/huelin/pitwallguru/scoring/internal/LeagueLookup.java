package dev.huelin.pitwallguru.scoring.internal;

import dev.huelin.pitwallguru.league.api.LeagueDirectory;
import dev.huelin.pitwallguru.league.api.LeagueScoringConfig;
import dev.huelin.pitwallguru.scoring.dto.LeagueMemberData;
import dev.huelin.pitwallguru.scoring.dto.OffsetTier;
import dev.huelin.pitwallguru.scoring.dto.ScoringConfigData;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * Reads league membership and scoring rules for scoring.
 *
 * Was an HTTP call to two league-service endpoints that did not exist, so every
 * league silently scored with zero members and default rules. Now a direct call
 * into the league domain; the JSON parsing of offsetTiers / activeBets stays
 * here, where it was before.
 */
@Component
public class LeagueLookup {

    private static final Logger log = LoggerFactory.getLogger(LeagueLookup.class);

    private final LeagueDirectory leagues;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public LeagueLookup(LeagueDirectory leagues) {
        this.leagues = leagues;
    }

    public List<LeagueMemberData> getMembers(UUID leagueId) {
        return leagues.getMembers(leagueId).stream()
            .map(m -> new LeagueMemberData(m.userId(), m.catchUpPoints(), m.joinedAt()))
            .toList();
    }

    /** Leagues any of these users belong to, so a league is scored from its first race on. */
    public java.util.Set<UUID> leaguesOf(java.util.Collection<UUID> userIds) {
        return userIds.isEmpty() ? java.util.Set.of() : leagues.getLeagueIdsOfUsers(userIds);
    }

    /** Catch-up points the user was granted on joining this league; 0 if not a member. */
    public int catchUpPoints(UUID leagueId, UUID userId) {
        return getMembers(leagueId).stream()
            .filter(m -> m.userId().equals(userId))
            .mapToInt(LeagueMemberData::catchUpPoints)
            .findFirst().orElse(0);
    }

    /** Public league, or the user is a member. */
    public boolean canView(UUID leagueId, UUID userId) {
        return leagues.canView(leagueId, userId);
    }

    /** Rules for a race, its season read from the race id ("2026-05"); see #298. */
    public ScoringConfigData getConfigForRace(UUID leagueId, String raceId, int raceNumber) {
        return getConfig(leagueId, seasonOf(raceId), raceNumber);
    }

    /** Season of a race id like "2026-05"; this year if it has none. */
    static int seasonOf(String raceId) {
        int dash = raceId == null ? -1 : raceId.indexOf('-');
        if (dash > 0) {
            try {
                return Integer.parseInt(raceId.substring(0, dash));
            } catch (NumberFormatException ignored) {
                // fall through
            }
        }
        return java.time.Year.now().getValue();
    }

    public ScoringConfigData getConfig(UUID leagueId, int season, int raceNumber) {
        return leagues.getEffectiveConfig(leagueId, season, raceNumber)
            .map(this::toScoringConfig)
            .orElseGet(() -> {
                log.warn("League {} has no scoring config — using defaults", leagueId);
                return defaultConfig();
            });
    }

    private ScoringConfigData toScoringConfig(LeagueScoringConfig c) {
        try {
            List<OffsetTier> tiers = objectMapper.readValue(
                c.offsetTiersJson(), new TypeReference<>() {});
            JsonNode activeBets = objectMapper.readTree(c.activeBetsJson());
            return new ScoringConfigData(
                c.predictionDepth(),
                c.exactPositionPoints(),
                tiers,
                c.inRangePoints(),
                c.betMultiplier(),
                activeBets.path("fastestLap").asBoolean(true),
                activeBets.path("dnfDsqDns").asBoolean(true),
                activeBets.path("scDeployed").asBoolean(true),
                activeBets.path("scCount").asBoolean(true),
                c.sprintScoringEnabled(),
                c.maxStakePerBet(),
                c.seasonPicksEnabled(),
                c.seasonPickPoints()
            );
        } catch (Exception e) {
            log.warn("Failed to parse scoring config for league — using defaults", e);
            return defaultConfig();
        }
    }

    private ScoringConfigData defaultConfig() {
        return new ScoringConfigData(
            10, 10,
            List.of(new OffsetTier(1, 7), new OffsetTier(2, 2)),
            1, new BigDecimal("2.0"),
            true, true, true, true, true, null
        );
    }
}
