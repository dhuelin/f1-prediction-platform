package dev.huelin.pitwallguru.auth.model;

import java.util.Locale;

/** Email addresses are stored and looked up trimmed and in lower case (#204). */
public final class Emails {

    private Emails() {}

    public static String normalise(String email) {
        return email == null ? null : email.trim().toLowerCase(Locale.ROOT);
    }
}
