package dev.huelin.pitwallguru.prediction.service;

import dev.huelin.pitwallguru.integration.f1data.F1DataClient;
import dev.huelin.pitwallguru.prediction.api.PredictionDirectory;
import dev.huelin.pitwallguru.scoring.api.ScoringDirectory;
import dev.huelin.pitwallguru.prediction.dto.BonusBetRequest;
import dev.huelin.pitwallguru.prediction.dto.BonusBetResponse;
import dev.huelin.pitwallguru.prediction.dto.InternalPredictionResponse;
import dev.huelin.pitwallguru.prediction.dto.MyPrediction;
import dev.huelin.pitwallguru.prediction.dto.PredictionResponse;
import dev.huelin.pitwallguru.prediction.dto.SubmitPredictionRequest;
import dev.huelin.pitwallguru.prediction.model.BonusBet;
import dev.huelin.pitwallguru.prediction.model.Prediction;
import dev.huelin.pitwallguru.prediction.model.PredictionEntry;
import dev.huelin.pitwallguru.prediction.repository.BonusBetRepository;
import dev.huelin.pitwallguru.prediction.repository.PredictionRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

@Service
public class PredictionService implements PredictionDirectory {

    private final PredictionRepository predictionRepository;
    private final BonusBetRepository bonusBetRepository;
    private final ScoringDirectory scoring;
    private final F1DataClient f1DataClient;
    private final Clock clock;

    public PredictionService(PredictionRepository predictionRepository,
                             BonusBetRepository bonusBetRepository,
                             ScoringDirectory scoring,
                             F1DataClient f1DataClient,
                             Clock clock) {
        this.predictionRepository = predictionRepository;
        this.bonusBetRepository = bonusBetRepository;
        this.scoring = scoring;
        this.f1DataClient = f1DataClient;
        this.clock = clock;
    }

    private void checkDeadline(String raceId, String sessionType) {
        Instant deadline = f1DataClient.getPredictionDeadline(raceId, sessionType);
        if (deadline != null && clock.instant().isAfter(deadline)) {
            throw new IllegalStateException("Prediction deadline has passed");
        }
    }

    @Transactional
    public PredictionResponse submitPrediction(UUID userId, String raceId, SubmitPredictionRequest req) {
        String sessionType = req.sessionType() != null ? req.sessionType() : "RACE";

        checkDeadline(raceId, sessionType);
        // Once the session has locked, it is closed even where no deadline is known.
        if (predictionRepository.existsByRaceIdAndSessionTypeAndLockedTrue(raceId, sessionType)) {
            throw new IllegalStateException("Prediction deadline has passed");
        }

        predictionRepository.findByUserIdAndRaceIdAndSessionType(userId, raceId, sessionType)
            .ifPresent(p -> { throw new IllegalStateException("Prediction already submitted"); });

        Prediction prediction = new Prediction();
        prediction.setUserId(userId);
        prediction.setRaceId(raceId);
        prediction.setSessionType(sessionType);
        prediction.setLocked(false);
        // Scoring drops predictions updated after the deadline, so stamp them with the app clock.
        Instant now = clock.instant();
        prediction.setSubmittedAt(now);
        prediction.setUpdatedAt(now);

        List<PredictionEntry> entries = buildEntries(req.rankedDriverCodes(), prediction);
        prediction.setEntries(entries);

        Prediction saved = predictionRepository.save(prediction);
        return toResponse(saved);
    }

    @Transactional
    public PredictionResponse updatePrediction(UUID userId, String raceId, SubmitPredictionRequest req) {
        String sessionType = req.sessionType() != null ? req.sessionType() : "RACE";

        checkDeadline(raceId, sessionType);

        Prediction prediction = predictionRepository
            .findByUserIdAndRaceIdAndSessionType(userId, raceId, sessionType)
            .orElseThrow(() -> new NoSuchElementException("No prediction found for this race"));

        if (prediction.isLocked()) {
            throw new IllegalStateException("Prediction is locked");
        }

        prediction.getEntries().clear();
        List<PredictionEntry> entries = buildEntries(req.rankedDriverCodes(), prediction);
        prediction.getEntries().addAll(entries);
        prediction.setUpdatedAt(clock.instant());

        Prediction saved = predictionRepository.save(prediction);
        return toResponse(saved);
    }

    @Transactional
    public BonusBetResponse submitBet(UUID userId, String raceId, String sessionType, UUID leagueId, BonusBetRequest req) {
        String sType = sessionType != null ? sessionType : "RACE";
        checkDeadline(raceId, sType);
        Prediction prediction = predictionRepository
            .findByUserIdAndRaceIdAndSessionType(userId, raceId, sType)
            .orElseThrow(() -> new NoSuchElementException("No prediction found for this race"));
        if (prediction.isLocked()) {
            throw new IllegalStateException("Prediction is locked");
        }
        // Validate stake inside the transaction to minimise the TOCTOU window
        if (leagueId != null) {
            int balance = scoring.getBalance(userId, leagueId);
            if (req.stake() > balance) {
                throw new IllegalArgumentException("Stake exceeds available points balance");
            }
        }
        // Same checks and stored forms as PUT /bets, so older clients score too.
        BonusBetRequest clean = BetRules.normalise(List.of(req)).get(0);
        boolean single = clean.betType() != dev.huelin.pitwallguru.prediction.model.BetType.DNF_DSQ_DNS;
        boolean duplicate = prediction.getBonusBets().stream().anyMatch(b -> b.getBetType() == clean.betType()
            && (single || b.getBetValue().equalsIgnoreCase(clean.betValue())));
        if (duplicate) {
            throw new InvalidBetException(BetRules.label(clean.betType()) + ": already placed");
        }
        BonusBet bet = new BonusBet();
        bet.setPrediction(prediction);
        bet.setBetType(clean.betType());
        bet.setStake(clean.stake());
        bet.setBetValue(clean.betValue());
        bet.setCreatedAt(clock.instant());
        BonusBet saved = bonusBetRepository.save(bet);
        return new BonusBetResponse(saved.getId(), saved.getBetType(), saved.getStake(), saved.getBetValue());
    }

    /**
     * Replaces the user's whole set of bets for this race in one transaction:
     * either every bet is saved or none is. Bets not in the list are removed.
     */
    @Transactional
    public List<BonusBetResponse> replaceBets(UUID userId, String raceId, String sessionType, List<BonusBetRequest> bets) {
        String sType = sessionType != null ? sessionType : "RACE";
        checkDeadline(raceId, sType);
        Prediction prediction = predictionRepository
            .lockByUserIdAndRaceIdAndSessionType(userId, raceId, sType)
            .orElseThrow(() -> new NoSuchElementException("No prediction found for this race"));
        if (prediction.isLocked()) {
            throw new IllegalStateException("Prediction is locked");
        }
        List<BonusBetRequest> clean = BetRules.normalise(bets);
        prediction.getBonusBets().clear();
        // Flush the deletes first so a re-placed bet never meets its old row.
        predictionRepository.saveAndFlush(prediction);
        Instant now = clock.instant();
        for (int i = 0; i < clean.size(); i++) {
            BonusBetRequest req = clean.get(i);
            BonusBet bet = new BonusBet();
            bet.setPrediction(prediction);
            bet.setBetType(req.betType());
            bet.setStake(req.stake());
            bet.setBetValue(req.betValue());
            // Scoring spends each league's points budget in createdAt order, so keep
            // the order the user listed the bets in (microsecond steps survive Postgres).
            bet.setCreatedAt(now.plusNanos(i * 1000L));
            prediction.getBonusBets().add(bet);
        }
        Prediction saved = predictionRepository.save(prediction);
        return saved.getBonusBets().stream()
            .map(b -> new BonusBetResponse(b.getId(), b.getBetType(), b.getStake(), b.getBetValue()))
            .toList();
    }

    // #160 — Retrieve a user's existing prediction (returns empty if none yet)
    public Optional<PredictionResponse> getPrediction(UUID userId, String raceId, String sessionType) {
        return predictionRepository.findByUserIdAndRaceIdAndSessionType(userId, raceId, sessionType)
            .map(this::toResponse);
    }

    /** The user's race and sprint predictions of a season, in calendar order. */
    @Transactional(readOnly = true)
    public List<MyPrediction> predictionsOfSeason(UUID userId, int season) {
        // Race ids are "2026-07": season and two-digit round.
        List<Prediction> predictions = predictionRepository.findByUserIdAndRaceIdStartingWith(userId, season + "-");
        if (predictions.isEmpty()) return List.of();
        var finishes = f1DataClient.finishPositions(season);
        return predictions.stream()
            .sorted(Comparator.comparing(Prediction::getRaceId).thenComparing(Prediction::getSessionType))
            .map(p -> {
                List<String> picks = p.getEntries().stream().map(PredictionEntry::getDriverCode).toList();
                return new MyPrediction(p.getRaceId(), p.getSessionType(), picks,
                    exactPicks(picks, finishes.get(new F1DataClient.SessionKey(p.getRaceId(), p.getSessionType()))));
            })
            .toList();
    }

    private static Integer exactPicks(List<String> picks, Map<String, Integer> finish) {
        if (finish == null) return null;
        return (int) IntStream.range(0, picks.size())
            .filter(i -> Integer.valueOf(i + 1).equals(finish.get(picks.get(i))))
            .count();
    }

    // #160 — Retrieve a user's bonus bets for a race
    public List<BonusBetResponse> getBets(UUID userId, String raceId, String sessionType) {
        return predictionRepository.findByUserIdAndRaceIdAndSessionType(userId, raceId, sessionType)
            .map(p -> bonusBetRepository.findByPredictionIdOrderByCreatedAtAscIdAsc(p.getId()).stream()
                .map(b -> new BonusBetResponse(b.getId(), b.getBetType(), b.getStake(), b.getBetValue()))
                .toList())
            .orElse(List.of());
    }

    @Override
    @Transactional(readOnly = true)
    public Set<UUID> usersWithPrediction(String raceId, String sessionType) {
        return Set.copyOf(predictionRepository.findUserIdsByRaceIdAndSessionType(raceId, sessionType));
    }

    @Override
    @Transactional(readOnly = true)
    public Map<UUID, Integer> countRacesPredicted(Collection<UUID> userIds) {
        if (userIds.isEmpty()) return Map.of();
        return predictionRepository.countRacesByUserIdIn(userIds).stream()
            .collect(Collectors.toMap(row -> (UUID) row[0], row -> ((Number) row[1]).intValue()));
    }

    @Override
    @Transactional
    public int lockRemaining(String raceId, String sessionType) {
        List<Prediction> open = predictionRepository.findByRaceIdAndSessionType(raceId, sessionType).stream()
            .filter(p -> !p.isLocked())
            .toList();
        open.forEach(p -> p.setLocked(true));
        predictionRepository.saveAll(open);
        return open.size();
    }

    // Entries and bets are lazy collections; scoring calls this from an async
    // listener with no session open, so it needs its own transaction.
    @Override
    @Transactional(readOnly = true)
    public List<InternalPredictionResponse> getLockedPredictions(String raceId, String sessionType) {
        return predictionRepository.findByRaceIdAndSessionTypeAndLockedTrue(raceId, sessionType)
            .stream()
            .map(PredictionService::toInternal)
            .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<InternalPredictionResponse> getPredictions(String raceId, String sessionType,
                                                           java.util.Collection<UUID> userIds) {
        return predictionRepository.findByRaceIdAndSessionTypeAndUserIdIn(raceId, sessionType, userIds)
            .stream()
            .map(PredictionService::toInternal)
            .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<InternalPredictionResponse> findPrediction(UUID userId, String raceId, String sessionType) {
        return predictionRepository.findByUserIdAndRaceIdAndSessionType(userId, raceId, sessionType)
            .map(PredictionService::toInternal);
    }

    private static InternalPredictionResponse toInternal(Prediction p) {
        return new InternalPredictionResponse(
                p.getUserId(),
                p.getSessionType(),
                p.getEntries().stream()
                    .sorted(Comparator.comparingInt(PredictionEntry::getPosition))
                    .map(PredictionEntry::getDriverCode)
                    .toList(),
                p.getBonusBets().stream()
                    .map(b -> new InternalPredictionResponse.InternalBetData(
                        b.getBetType().name(), b.getStake(), b.getBetValue()))
                    .toList(),
                p.getUpdatedAt()
            );
    }

    private List<PredictionEntry> buildEntries(List<String> driverCodes, Prediction prediction) {
        if (Set.copyOf(driverCodes).size() != driverCodes.size()) {
            throw new IllegalArgumentException("Each driver can be picked once");
        }
        return IntStream.range(0, driverCodes.size())
            .mapToObj(i -> {
                PredictionEntry entry = new PredictionEntry();
                entry.setPrediction(prediction);
                entry.setPosition(i + 1);
                entry.setDriverCode(driverCodes.get(i));
                return entry;
            })
            .toList();
    }

    private PredictionResponse toResponse(Prediction prediction) {
        List<String> driverCodes = prediction.getEntries().stream()
            .sorted(Comparator.comparingInt(PredictionEntry::getPosition))
            .map(PredictionEntry::getDriverCode)
            .toList();
        return new PredictionResponse(
            prediction.getId(),
            prediction.getUserId(),
            prediction.getRaceId(),
            prediction.getSessionType(),
            prediction.isLocked(),
            driverCodes
        );
    }
}
