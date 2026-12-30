package dev.huelin.pitwallguru.auth.dto;

import java.time.Instant;
import java.util.UUID;

public record UserProfileResponse(
    UUID id,
    String email,
    String username,
    /** False while the name is a made-up one; the phone app then asks for one. */
    boolean usernameChosen,
    boolean emailVerified,
    /** The address is not confirmed yet and this server can send the email for it (#409). */
    boolean canConfirmEmail,
    /** Has signed in with Apple: the iPhone app asks Apple for a code before it deletes the account (#386). */
    boolean appleLinked,
    Instant createdAt
) {}
