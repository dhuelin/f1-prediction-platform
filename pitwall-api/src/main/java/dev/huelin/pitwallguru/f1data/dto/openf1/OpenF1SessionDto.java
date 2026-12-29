package dev.huelin.pitwallguru.f1data.dto.openf1;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

@JsonIgnoreProperties(ignoreUnknown = true)
public record OpenF1SessionDto(
    @JsonProperty("session_key") Integer sessionKey,
    @JsonProperty("session_name") String sessionName,
    @JsonProperty("session_type") String sessionType,
    @JsonProperty("date_start") String dateStart,
    @JsonProperty("year") Integer year,
    @JsonProperty("meeting_key") Integer meetingKey,
    @JsonProperty("is_cancelled") Boolean cancelled
) {
    public OpenF1SessionDto(Integer sessionKey, String sessionName, String sessionType, String dateStart, Integer year) {
        this(sessionKey, sessionName, sessionType, dateStart, year, null, null);
    }
}
