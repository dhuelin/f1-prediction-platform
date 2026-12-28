package com.f1predict.league.api;

import java.time.Instant;
import java.util.UUID;

public record LeagueMemberSnapshot(UUID userId, int catchUpPoints, Instant joinedAt) {}
