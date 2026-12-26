package com.f1predict.names;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Refuses offensive player and league names (#387). Everyone sees every name in
 * the global league, and both stores ask for a filter. It catches the usual
 * spellings (accents, "h1tler", "f.u.c.k", "fuuuck"); what gets past it can be
 * reported. The words are in name-filter.txt.
 */
public final class NameFilter {

    static final String REFUSED = "This name isn't allowed. Please choose another one.";

    private static final List<String> ANYWHERE = new ArrayList<>();
    private static final Set<String> WORDS = new HashSet<>();

    static {
        try (InputStream in = NameFilter.class.getResourceAsStream("/name-filter.txt");
             BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            boolean anywhere = false;
            for (String line; (line = reader.readLine()) != null; ) {
                line = line.strip();
                if (line.isEmpty() || line.startsWith("#")) continue;
                if (line.startsWith("[")) anywhere = line.equals("[anywhere]");
                else if (anywhere) ANYWHERE.add(line);
                else WORDS.add(line);
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private NameFilter() {}

    /** 400 with a message for the player when the name is not allowed. */
    public static void check(String name) {
        if (!allows(name)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, REFUSED);
    }

    public static boolean allows(String name) {
        for (String word : wordsOf(name)) {
            for (String spelling : spellings(word)) {
                if (WORDS.contains(spelling) || ANYWHERE.stream().anyMatch(spelling::contains)) return false;
            }
            // "fuuck": only against the unmistakable words.
            String single = word.replaceAll("(.)\\1+", "$1");
            if (ANYWHERE.stream().anyMatch(unleet(single)::contains)) return false;
        }
        return true;
    }

    /** The words of a name, split at spaces, signs and "camelCase"; single letters in a row count as one word. */
    private static Set<String> wordsOf(String name) {
        String plain = Normalizer.normalize(name, Normalizer.Form.NFKD).replaceAll("[\\p{M}\\p{Cf}]", "");
        Set<String> words = new LinkedHashSet<>();
        // '@', '$' and '!' stand in for letters inside a word.
        for (String text : List.of(plain, plain.replaceAll("(\\p{Ll})(\\p{Lu})", "$1 $2"))) {
            StringBuilder letters = new StringBuilder();
            for (String word : text.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}@$!]+")) {
                if (word.length() == 1) {
                    letters.append(word);
                    continue;
                }
                words.add(letters.toString());
                letters.setLength(0);
                words.add(word);
            }
            words.add(letters.toString());
        }
        words.remove("");
        return words;
    }

    private static Set<String> spellings(String word) {
        Set<String> out = new LinkedHashSet<>();
        for (String s : List.of(word, word.replaceAll("(.)\\1{2,}", "$1"), word.replaceAll("(.)\\1{2,}", "$1$1"))) {
            out.add(s);
            // A number alone stays one: "455" is not a word.
            if (s.chars().anyMatch(Character::isLetter)) {
                out.add(unleet(s));
                out.add(s.replaceAll("[^\\p{L}]", ""));
            }
        }
        return out;
    }

    private static String unleet(String s) {
        return s.replace('0', 'o').replace('1', 'i').replace('3', 'e').replace('4', 'a').replace('5', 's')
            .replace('7', 't').replace('@', 'a').replace('$', 's').replace('!', 'i');
    }
}
