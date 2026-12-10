package com.f1predict.f1data.service;

import com.f1predict.f1data.client.F1Feed;
import com.f1predict.f1data.dto.jolpica.JolpicaDriverDto;
import com.f1predict.f1data.model.Driver;
import com.f1predict.f1data.repository.DriverRepository;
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
        return written;
    }
}
