package dev.huelin.pitwallguru.notification.service;

import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.notification.model.DeviceToken;
import dev.huelin.pitwallguru.notification.model.NotificationPreferences;
import dev.huelin.pitwallguru.notification.push.PushDispatcher;
import dev.huelin.pitwallguru.notification.push.PushPayload;
import dev.huelin.pitwallguru.notification.repository.DeviceTokenRepository;
import dev.huelin.pitwallguru.notification.repository.NotificationPreferencesRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.stream.Collectors;

@Service
public class NotificationService {

    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);

    private final DeviceTokenRepository tokenRepository;
    private final NotificationPreferencesRepository prefsRepository;
    private final PushDispatcher pushDispatcher;
    private final F1DataClient f1Data;

    public NotificationService(DeviceTokenRepository tokenRepository,
                               NotificationPreferencesRepository prefsRepository,
                               PushDispatcher pushDispatcher,
                               F1DataClient f1Data) {
        this.f1Data = f1Data;
        this.tokenRepository = tokenRepository;
        this.prefsRepository = prefsRepository;
        this.pushDispatcher = pushDispatcher;
    }

    /** Devices of players with the prediction reminder on, leaving out the given users. */
    public List<DeviceToken> predictionReminderRecipients(Set<UUID> excludedUsers) {
        return getTokensForPref(NotificationPreferences::isPredictionReminder).stream()
            .filter(token -> !excludedUsers.contains(token.getUserId()))
            .toList();
    }

    /** "Predictions lock in 2 hours" for one race session. */
    public void sendPredictionReminder(List<DeviceToken> tokens, String raceId, String raceName,
                                       String sessionType) {
        if (tokens.isEmpty()) return;
        boolean sprint = "SPRINT".equals(sessionType);
        log.info("Sending pre-lock reminder for race {} session {} to {} token(s)", raceId, sessionType, tokens.size());
        pushDispatcher.dispatch(tokens, new PushPayload(
            sprint ? "Sprint predictions lock in 2 hours" : "Predictions lock in 2 hours",
            "Make your " + (sprint ? "sprint " : "") + "picks for the " + raceName + " before "
                + (sprint ? "sprint qualifying" : "qualifying") + " starts.",
            Map.of("type", "PREDICTION_REMINDER", "raceId", raceId, "sessionType", sessionType)
        ));
    }

    /** "The season starts this week", about three days before the opener's first lock (#394). */
    public void sendOpenerReminder(List<DeviceToken> tokens, String raceId, String raceName, String sessionType) {
        if (tokens.isEmpty()) return;
        log.info("Sending opener reminder for race {} to {} token(s)", raceId, tokens.size());
        // No time of day: players are in many time zones.
        pushDispatcher.dispatch(tokens, new PushPayload(
            "The new season starts this week",
            ("SPRINT".equals(sessionType) ? "Sprint predictions" : "Predictions") + " for the " + raceName
                + " lock in about 3 days. Make your picks now.",
            Map.of("type", "PREDICTION_REMINDER", "raceId", raceId, "sessionType", sessionType)
        ));
    }

    /** Devices of players with the race start push on. */
    public List<DeviceToken> raceStartRecipients() {
        return getTokensForPref(NotificationPreferences::isRaceStart);
    }

    /** The Grand Prix starts now; picks have been locked since qualifying. */
    public void sendRaceStartAlert(List<DeviceToken> tokens, String raceId, String raceName) {
        if (tokens.isEmpty()) return;
        log.info("Sending race start alert for race {} to {} token(s)", raceId, tokens.size());
        pushDispatcher.dispatch(tokens, new PushPayload(
            "Lights out!",
            "The " + raceName + " is starting. Points appear once the results are in.",
            Map.of("type", "RACE_START", "raceId", raceId)
        ));
    }

    public void sendResultsPublished(String raceId, String sessionType) {
        List<DeviceToken> tokens = getTokensForPref(NotificationPreferences::isResultsPublished);
        if (tokens.isEmpty()) return;
        log.info("Sending results published for race {} {} to {} token(s)", raceId, sessionType, tokens.size());
        pushDispatcher.dispatch(tokens, new PushPayload(
            "SPRINT".equals(sessionType) ? "Sprint results are in!" : "Results are in!",
            "The points for " + sessionName(raceId, sessionType) + " are ready. See how you scored.",
            Map.of("type", "RESULTS_PUBLISHED", "raceId", raceId, "sessionType", sessionType)
        ));
    }

    public void sendScoreAmended(String raceId, String sessionType, String reason) {
        List<DeviceToken> tokens = getTokensForPref(NotificationPreferences::isScoreAmended);
        if (tokens.isEmpty()) return;
        log.info("Sending score amended for race {} {} reason={} to {} token(s)",
            raceId, sessionType, reason, tokens.size());
        pushDispatcher.dispatch(tokens, new PushPayload(
            "Scores updated",
            amendedText(sessionName(raceId, sessionType), reason),
            Map.of("type", "SCORE_AMENDED", "raceId", raceId, "sessionType", sessionType)
        ));
    }

    /** "the Bahrain Grand Prix" or "the Bahrain Grand Prix sprint"; never the race id. */
    private String sessionName(String raceId, String sessionType) {
        boolean sprint = "SPRINT".equals(sessionType);
        return f1Data.raceName(raceId)
            .map(name -> "the " + name + (sprint ? " sprint" : ""))
            .orElse(sprint ? "the sprint" : "the race");
    }

    /** Push text for a re-score; reasons are codes from ResultAmendedEvent and the owner's rulings (#192). */
    static String amendedText(String session, String reason) {
        String what = switch (reason == null ? "" : reason) {
            case "POST_RACE_TIME_PENALTY" -> "Stewards' penalties changed the results of " + session + ".";
            case "POST_RACE_DSQ" -> "A driver was disqualified from " + session + ".";
            case "RESULTS_COMPLETED" -> "The full results of " + session + " are in.";
            case "FASTEST_LAP_AMENDED" -> "The fastest lap of " + session + " was corrected.";
            case "RULING_HALF_POINTS" -> capitalised(session) + " ended early, so half points are awarded.";
            case "RULING_CANCELLED" -> capitalised(session) + " was cancelled, so it scores no points.";
            case "RULING_NORMAL" -> capitalised(session) + " is scored in full again.";
            default -> "The results of " + session + " were amended.";
        };
        return what + " Your score may have changed.";
    }

    private static String capitalised(String text) {
        return Character.toUpperCase(text.charAt(0)) + text.substring(1);
    }

    private List<DeviceToken> getTokensForPref(Predicate<NotificationPreferences> prefCheck) {
        List<DeviceToken> allTokens = tokenRepository.findAll();
        if (allTokens.isEmpty()) return List.of();

        Set<UUID> userIds = allTokens.stream()
            .map(DeviceToken::getUserId)
            .collect(Collectors.toSet());

        Map<UUID, NotificationPreferences> prefsByUser = prefsRepository.findByUserIdIn(userIds)
            .stream()
            .collect(Collectors.toMap(NotificationPreferences::getUserId, p -> p));

        return allTokens.stream()
            .filter(token -> {
                NotificationPreferences prefs = prefsByUser.get(token.getUserId());
                return prefs == null || prefCheck.test(prefs); // default: enabled when no row
            })
            .toList();
    }
}
