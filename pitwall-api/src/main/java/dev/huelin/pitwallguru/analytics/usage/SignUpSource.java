package dev.huelin.pitwallguru.analytics.usage;

import java.util.Locale;

/**
 * Where a new account came from (#393): a friend's invite link, or the ?ref= of
 * the link that was opened. Coarse on purpose, so it says which channel works
 * and nothing about the person. Add a channel here before posting its link.
 */
public enum SignUpSource {
    INVITE, SITE, REDDIT, DISCORD, INSTAGRAM, TIKTOK, YOUTUBE, X, OTHER;

    /** A word that is not on the list is OTHER; the word itself is not kept. */
    static SignUpSource of(String ref) {
        for (SignUpSource source : values()) {
            if (source.name().equals(ref.toUpperCase(Locale.ROOT))) return source;
        }
        return OTHER;
    }
}
