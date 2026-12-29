package dev.huelin.pitwallguru.analytics.usage;

/** Where a request came from, told from the User-Agent every client already sends. */
public enum Platform {
    WEB, IOS, ANDROID;

    /**
     * Null for anything that is not one of the three apps, such as the deploy
     * smoke test (curl) and the season bots, so those never count as people.
     * The iOS app sends "PitwallGuru/123 CFNetwork/… Darwin/…" and the Android
     * app "okhttp/…": the defaults of the platform's HTTP client.
     */
    static Platform of(String userAgent) {
        if (userAgent == null) return null;
        if (userAgent.startsWith("Mozilla/")) return WEB;
        if (userAgent.contains("CFNetwork/")) return IOS;
        if (userAgent.startsWith("okhttp/")) return ANDROID;
        return null;
    }
}
