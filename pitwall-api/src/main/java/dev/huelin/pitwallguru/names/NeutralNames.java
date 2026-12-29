package dev.huelin.pitwallguru.names;

import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Predicate;

/** Made-up names that say nothing about anyone: "Player 482913" (#380, #387). */
public final class NeutralNames {

    private static final int TRIES = 20;

    private NeutralNames() {}

    /** The first free one. The number grows with the tries, so it is found however many are taken. */
    public static String next(String prefix, Predicate<String> taken) {
        long range = 900_000;
        for (int i = 0; i < TRIES; i++) {
            String name = prefix + " " + ThreadLocalRandom.current().nextLong(range / 9, range / 9 * 10);
            if (!taken.test(name)) return name;
            if (i % 5 == 4) range *= 10;
        }
        throw new IllegalStateException("No free name for " + prefix);
    }
}
