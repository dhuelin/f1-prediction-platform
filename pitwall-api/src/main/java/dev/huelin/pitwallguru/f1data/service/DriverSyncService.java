package dev.huelin.pitwallguru.f1data.service;

import dev.huelin.pitwallguru.f1data.client.F1Feed;
import dev.huelin.pitwallguru.f1data.dto.jolpica.JolpicaDriverDto;
import dev.huelin.pitwallguru.f1data.model.Driver;
import dev.huelin.pitwallguru.f1data.repository.DriverRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Keeps the drivers table (the prediction pickers' list) in line with the season's entry list. */
@Service
public class DriverSyncService {

    private final F1Feed feed;
    private final DriverRepository driverRepository;

    public DriverSyncService(F1Feed feed, DriverRepository driverRepository) {
        this.feed = feed;
        this.driverRepository = driverRepository;
    }

    /** Returns how many drivers were written. Drivers without a three-letter code are skipped. */
    @Transactional
    public int syncDrivers(int season) {
        int written = 0;
        for (JolpicaDriverDto dto : feed.fetchDrivers(season)) {
            if (dto.code() == null || dto.code().length() != 3) continue;
            Driver driver = driverRepository.findById(dto.code()).orElseGet(Driver::new);
            driver.setCode(dto.code());
            driver.setDriverNumber(ResultStatus.position(dto.permanentNumber()));
            driver.setFirstName(dto.givenName() != null ? dto.givenName() : "");
            driver.setLastName(dto.familyName() != null ? dto.familyName() : dto.code());
            driver.setNationality(dto.nationality());
            driver.setSeason(season);
            driverRepository.save(driver);
            written++;
        }
        syncTeams(season);
        return written;
    }

    /**
     * The team each driver drives for, from the official standings: this season's
     * once it has started, last season's before (season picks offer that line-up
     * until the new one is out). A failure leaves the teams as they were.
     */
    private void syncTeams(int season) {
        try {
            feed.fetchStandings(season).or(() -> feed.fetchStandings(season - 1)).ifPresent(st -> {
                for (F1Feed.DriverTeam dt : st.drivers()) {
                    if (dt.team() == null) continue;
                    driverRepository.findById(dt.code()).ifPresent(d -> {
                        d.setConstructorName(dt.team());
                        driverRepository.save(d);
                    });
                }
            });
        } catch (RuntimeException e) {
            org.slf4j.LoggerFactory.getLogger(DriverSyncService.class)
                .warn("Couldn't read the {} standings for driver teams: {}", season, e.getMessage());
        }
    }
}
