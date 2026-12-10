package com.f1predict.f1data.service;

import com.f1predict.common.events.*;
import com.f1predict.f1data.client.F1ApiException;
import com.f1predict.f1data.client.F1Feed;
import com.f1predict.f1data.dto.jolpica.JolpicaResultDto;
import com.f1predict.f1data.model.Race;
import com.f1predict.f1data.model.RaceResult;
import com.f1predict.f1data.model.Session;
import com.f1predict.f1data.publisher.F1EventPublisher;
import com.f1predict.f1data.repository.RaceRepository;
import com.f1predict.f1data.repository.RaceResultRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class ResultAmendmentService {

    private static final Logger log = LoggerFactory.getLogger(ResultAmendmentService.class);

    private final F1Feed feed;
    private final Clock clock;
    private final RaceRepository raceRepository;
    private final RaceResultRepository raceResultRepository;
    private final F1EventPublisher eventPublisher;

    public ResultAmendmentService(F1Feed feed,
                                   RaceRepository raceRepository,
                                   RaceResultRepository raceResultRepository,
                                   F1EventPublisher eventPublisher,
                                   Clock clock) {
        this.feed = feed;
        this.clock = clock;
        this.raceRepository = raceRepository;
        this.raceResultRepository = raceResultRepository;
        this.eventPublisher = eventPublisher;
    }

    @Scheduled(cron = "0 0 * * * *")
    public void checkForAmendments() {
        Instant now = clock.instant();
        Instant cutoff = now.minus(48, ChronoUnit.HOURS);
        List<Race> recentRaces = raceRepository.findByRaceDateBetween(cutoff, now);

        for (Race race : recentRaces) {
            try {
                checkRaceForAmendments(race);
            } catch (F1ApiException e) {
                log.warn("Failed to fetch amendment data for race {}: {}", race.getId(), e.getMessage());
            }
        }
    }

    @Transactional
    private void checkRaceForAmendments(Race race) {
        List<JolpicaResultDto> latest = feed.fetchRaceResults(race.getSeason(), race.getRound());
        if (latest.isEmpty()) return;

        List<RaceResult> stored = raceResultRepository.findByRaceIdAndSessionType(
            race.getId(), Session.SessionType.RACE);

        Map<String, RaceResult> storedByDriver = new HashMap<>();
        for (RaceResult r : stored) storedByDriver.put(r.getDriverCode(), r);

        Map<String, List<RaceResultFinalEvent.DriverResult>> byReason = new LinkedHashMap<>();

        for (JolpicaResultDto dto : latest) {
            String code = dto.driver().code();
            Integer newPosition = ResultStatus.position(dto.position());
            RaceResult.DriverStatus newStatus = ResultStatus.of(dto.status());

            RaceResult stored_ = storedByDriver.get(code);
            if (stored_ == null) continue;

            boolean positionChanged = !Objects.equals(stored_.getFinishPosition(), newPosition);
            boolean statusChanged = stored_.getStatus() != newStatus;

            if (positionChanged || statusChanged) {
                stored_.setFinishPosition(newPosition);
                stored_.setStatus(newStatus);
                stored_.setAmendedAt(clock.instant());
                raceResultRepository.save(stored_);

                String reason = (newStatus == RaceResult.DriverStatus.DSQ)
                    ? "POST_RACE_DSQ"
                    : "POST_RACE_TIME_PENALTY";

                byReason.computeIfAbsent(reason, k -> new ArrayList<>())
                    .add(new RaceResultFinalEvent.DriverResult(
                        code, newPosition != null ? newPosition : 0,
                        RaceResultFinalEvent.DriverStatus.valueOf(newStatus.name())));
            }
        }

        for (Map.Entry<String, List<RaceResultFinalEvent.DriverResult>> entry : byReason.entrySet()) {
            eventPublisher.publishResultAmended(new ResultAmendedEvent(
                race.getId(),
                SessionCompleteEvent.SessionType.RACE,
                entry.getValue(),
                entry.getKey(),
                null,   // fastestLapDriver unknown at amendment time; scoring service handles null
                0));    // safetyCarsDeployed not applicable for post-race amendments
        }
    }
}
