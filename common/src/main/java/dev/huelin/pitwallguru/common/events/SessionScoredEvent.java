package dev.huelin.pitwallguru.common.events;

/**
 * A race or sprint was scored after its results came in or changed. Not published
 * when scoring only catches up on a session it missed.
 *
 * @param amendmentReason null for the first scoring, else as in {@link ResultAmendedEvent}
 */
public record SessionScoredEvent(
    String raceId,
    SessionCompleteEvent.SessionType sessionType,
    String amendmentReason
) {}
