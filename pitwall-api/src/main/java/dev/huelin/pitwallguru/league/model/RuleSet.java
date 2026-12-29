package dev.huelin.pitwallguru.league.model;

import java.math.BigDecimal;
import java.util.Locale;

/**
 * Ready-made league rules picked when a league is created (#291). Every league
 * scores the same shared prediction, so its rules are what makes it differ.
 * The admin can fine-tune any number afterwards in the league settings.
 * The one-line summaries live in web and mobile en.json
 * (leagues.rules.*Summary): change them with these numbers.
 */
public enum RuleSet {
    /** The defaults of {@link ScoringConfig}. */
    CLASSIC(10, 10, "[{\"offset\":1,\"points\":7},{\"offset\":2,\"points\":2}]", 1, "2.0", true, true, 20, null),
    /** Top 5, no bonus bets, Grand Prix only. */
    CASUAL(5, 10, "[{\"offset\":1,\"points\":5},{\"offset\":2,\"points\":3}]", 1, "2.0", false, false, 20, null),
    /** Only exact or one-place-off picks score. */
    EXPERT(10, 15, "[{\"offset\":1,\"points\":5}]", 0, "2.0", true, true, 30, null),
    /**
     * Classic points, bonus bets pay three times the stake. Capped at 25 a
     * bet: at 3x an uncapped all-in on a likely bet would decide the league.
     */
    HIGH_STAKES(10, 10, "[{\"offset\":1,\"points\":7},{\"offset\":2,\"points\":2}]", 1, "3.0", true, true, 20, 25);

    static final String ALL_BETS = "{\"fastestLap\":true,\"dnfDsqDns\":true,\"scDeployed\":true,\"scCount\":true}";
    static final String NO_BETS = "{\"fastestLap\":false,\"dnfDsqDns\":false,\"scDeployed\":false,\"scCount\":false}";

    private final int depth;
    private final int exactPoints;
    private final String offsetTiers;
    private final int inRangePoints;
    private final BigDecimal betMultiplier;
    private final boolean bets;
    private final boolean sprints;
    private final int seasonPickPoints;
    private final Integer maxStakePerBet;

    RuleSet(int depth, int exactPoints, String offsetTiers, int inRangePoints, String betMultiplier,
            boolean bets, boolean sprints, int seasonPickPoints, Integer maxStakePerBet) {
        this.depth = depth;
        this.exactPoints = exactPoints;
        this.offsetTiers = offsetTiers;
        this.inRangePoints = inRangePoints;
        this.betMultiplier = new BigDecimal(betMultiplier);
        this.bets = bets;
        this.sprints = sprints;
        this.seasonPickPoints = seasonPickPoints;
        this.maxStakePerBet = maxStakePerBet;
    }

    /** CLASSIC, CASUAL, EXPERT or HIGH_STAKES, any casing. */
    public static RuleSet parse(String value) {
        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("rules must be CLASSIC, CASUAL, EXPERT or HIGH_STAKES");
        }
    }

    public void applyTo(ScoringConfig config) {
        config.setPredictionDepth(depth);
        config.setExactPositionPoints(exactPoints);
        config.setOffsetTiers(offsetTiers);
        config.setInRangePoints(inRangePoints);
        config.setBetMultiplier(betMultiplier);
        config.setActiveBets(bets ? ALL_BETS : NO_BETS);
        config.setSprintScoringEnabled(sprints);
        config.setMaxStakePerBet(maxStakePerBet);
        config.setSeasonPicksEnabled(true);
        config.setSeasonPickPoints(seasonPickPoints);
    }
}
