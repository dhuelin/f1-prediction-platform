package dev.huelin.pitwallguru.league.service;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.util.Map;

/**
 * Checks the two league rules that arrive as JSON text (offsetTiers and
 * activeBets) before they are stored: scoring and every member's app read them.
 */
final class RulesJson {

    private static final int MAX_LENGTH = 2_000;
    private static final int MAX_TIERS = 20;
    private static final int MAX_POINTS = 100;
    private static final ObjectMapper MAPPER = JsonMapper.builder()
        .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).build();

    private RulesJson() {}

    /** A list of {"offset":1-20,"points":0-100}. */
    static String offsetTiers(String json) {
        JsonNode tiers = parse(json, "offsetTiers");
        if (!tiers.isArray() || tiers.size() > MAX_TIERS) {
            throw new IllegalArgumentException("offsetTiers must be a list of at most " + MAX_TIERS + " tiers");
        }
        for (JsonNode tier : tiers) {
            if (!tier.isObject() || tier.size() != 2
                    || !inRange(tier.path("offset"), 1, 20) || !inRange(tier.path("points"), 0, MAX_POINTS)) {
                throw new IllegalArgumentException("Each tier needs an offset (1-20) and points (0-" + MAX_POINTS + ")");
            }
        }
        return json;
    }

    /** An object of on/off switches. */
    static String activeBets(String json) {
        JsonNode bets = parse(json, "activeBets");
        if (!bets.isObject()) {
            throw new IllegalArgumentException("activeBets must be an object");
        }
        for (Map.Entry<String, JsonNode> bet : bets.properties()) {
            if (!bet.getValue().isBoolean()) {
                throw new IllegalArgumentException("activeBets values must be true or false");
            }
        }
        return json;
    }

    private static boolean inRange(JsonNode n, int min, int max) {
        return n.isInt() && n.intValue() >= min && n.intValue() <= max;
    }

    private static JsonNode parse(String json, String field) {
        if (json.length() > MAX_LENGTH) {
            throw new IllegalArgumentException(field + " is too long");
        }
        try {
            return MAPPER.readTree(json);
        } catch (JacksonException e) {
            throw new IllegalArgumentException(field + " is not valid JSON");
        }
    }
}
