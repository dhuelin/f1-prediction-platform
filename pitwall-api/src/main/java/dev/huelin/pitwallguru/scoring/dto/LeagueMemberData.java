package dev.huelin.pitwallguru.scoring.dto;

import java.time.Instant;
import java.util.UUID;

public record LeagueMemberData(UUID userId, int catchUpPoints, Instant joinedAt) {}
