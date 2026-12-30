package dev.huelin.pitwallguru.auth.dto;

import jakarta.validation.constraints.Size;

/** @param appleAuthorizationCode a fresh code from Sign in with Apple, so the link can be removed at Apple too (#386) */
public record DeleteAccountRequest(@Size(max = 2048) String appleAuthorizationCode) {}
