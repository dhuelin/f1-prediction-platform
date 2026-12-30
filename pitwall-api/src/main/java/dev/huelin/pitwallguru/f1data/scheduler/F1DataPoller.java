package dev.huelin.pitwallguru.f1data.scheduler;

import dev.huelin.pitwallguru.f1data.repository.RaceRepository;
import dev.huelin.pitwallguru.f1data.service.DriverSyncService;
import dev.huelin.pitwallguru.f1data.service.LiveSessionService;
import dev.huelin.pitwallguru.f1data.service.RaceCalendarService;
import dev.huelin.pitwallguru.f1data.service.Seasons;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDate;
import java.time.Year;

@Component
public class F1DataPoller {
    private static final Logger log = LoggerFactory.getLogger(F1DataPoller.class);

    private final RaceCalendarService calendarService;
    private final DriverSyncService driverSyncService;
    private final LiveSessionService liveSessionService;
    private final RaceWeekendDetector weekendDetector;
    private final RaceRepository raceRepository;
    private final Seasons seasons;
    private final Clock clock;
    private final boolean syncOnStartup;

    public F1DataPoller(RaceCalendarService calendarService,
                        DriverSyncService driverSyncService,
                        LiveSessionService liveSessionService,
                        RaceWeekendDetector weekendDetector,
                        RaceRepository raceRepository,
                        Seasons seasons,
                        Clock clock,
                        @Value("${pitwall.f1.sync-on-startup:false}") boolean syncOnStartup,
                        @Value("${pitwall.sim.enabled:false}") boolean simulation) {
        this.syncOnStartup = syncOnStartup || simulation;
        this.calendarService = calendarService;
        this.driverSyncService = driverSyncService;
        this.liveSessionService = liveSessionService;
        this.weekendDetector = weekendDetector;
        this.raceRepository = raceRepository;
        this.seasons = seasons;
        this.clock = clock;
    }

    private int season() {
        return Year.now(clock).getValue();
    }

    /**
     * A fresh database (new environment, new season, a season simulation) gets its
     * calendar and drivers at startup instead of at the next 6am sync. On in a
     * simulation; elsewhere only with pitwall.f1.sync-on-startup, so tests never
     * call Jolpica.
     */
    @EventListener(ApplicationReadyEvent.class)
    public void syncIfEmpty() {
        if (!syncOnStartup) return;
        int season = season();
        boolean missing = false;
        for (int year : new int[] {season, season + 1}) {
            if (!raceRepository.findBySeason(year).isEmpty()) continue;
            missing = true;
            syncCalendar(year);
        }
        if (missing) syncDrivers();
    }

    /** Daily at 6am: this season, and the next one so it is there before New Year (#367). */
    @Scheduled(cron = "0 0 6 * * *")
    public void dailyCalendarSync() {
        int season = season();
        syncCalendar(season);
        syncCalendar(season + 1);
        syncDrivers();
        warnIfEmpty(season);
        if (LocalDate.now(clock).getMonthValue() >= 11) warnIfEmpty(season + 1);
    }

    private void warnIfEmpty(int season) {
        if (raceRepository.findBySeason(season).isEmpty()) {
            log.warn("No races known for {}: players have nothing to predict", season);
        }
    }

    private void syncCalendar(int season) {
        try {
            calendarService.syncCalendar(season);
        } catch (RuntimeException e) {
            log.warn("Calendar sync of {} failed, the next sync will retry: {}", season, e.getMessage());
        }
    }

    /**
     * Also in a race week, for a stand-in. Only the season being played: the table
     * holds a driver once, so next season's entry list would empty this one's.
     */
    private void syncDrivers() {
        int season = seasons.current();
        try {
            // A new database has no line-up at all until the season has started.
            if (driverSyncService.syncDrivers(season) == 0 && seasons.lineup(season).isEmpty()) {
                driverSyncService.syncDrivers(season - 1);
            }
        } catch (RuntimeException e) {
            log.warn("Driver sync of {} failed, the next sync will retry: {}", season, e.getMessage());
        }
    }

    // Race weekend: every 5 minutes
    @Scheduled(fixedDelay = 300_000)
    public void raceWeekendPoll() {
        if (weekendDetector.isRaceWeekend() && !weekendDetector.isSessionActive()) {
            calendarService.syncCalendar(season());
        }
    }

    // Active qualifying: every 30 seconds
    @Scheduled(fixedDelay = 30_000)
    public void qualifyingPoll() {
        if (weekendDetector.isQualifyingActive()) {
            liveSessionService.pollQualifyingState();
        }
    }

    // Active race: every 5 seconds. Not for sprints: the Live screen and the projected
    // scores only know the race.
    @Scheduled(fixedDelay = 5_000)
    public void liveRacePoll() {
        if (weekendDetector.isRaceActive()) {
            liveSessionService.pollLivePositions();
        }
    }
}
