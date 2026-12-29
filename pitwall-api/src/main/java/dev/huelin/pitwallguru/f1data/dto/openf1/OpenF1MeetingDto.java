package dev.huelin.pitwallguru.f1data.dto.openf1;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

/** A race weekend or test. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record OpenF1MeetingDto(
    @JsonProperty("meeting_key") Integer meetingKey,
    @JsonProperty("meeting_name") String meetingName,
    @JsonProperty("location") String location,
    @JsonProperty("country_name") String countryName,
    @JsonProperty("circuit_short_name") String circuitShortName,
    @JsonProperty("is_cancelled") Boolean cancelled
) {}
