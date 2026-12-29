package dev.huelin.pitwallguru.names;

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
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Refuses offensive player and league names (#387). Everyone sees every name in
 * the global league, and both stores ask for a filter. It catches the usual
 * spellings (accents, "h1tler", "f.u.c.k", "fuuuck", "Sieg Heil"); what gets past it can be
 * reported. The words are in name-filter.txt.
 */
public final class NameFilter {

    static final String REFUSED = "This name isn't allowed. Please choose another one.";
    static final String INVISIBLE = "A name can't contain line breaks or invisible signs.";

    /** Line breaks and signs that turn the text around could fake another name or line. */
    private static final Pattern UNSEEN = Pattern.compile("[\\p{Cc}\\p{Zl}\\p{Zp}\u202A-\u202E\u2066-\u2069]");

    /** Cyrillic, Greek and Turkish letters that look like Latin ones. */
    private static final String LOOKALIKES = "\u0430\u0435\u043E\u0440\u0441\u0445\u0443\u0456\u043A\u043D\u0442\u03B1\u03B5\u03BF\u03C1\u03B9\u03BA\u03C5\u0131";
    private static final String LATIN      = "aeopcxyikhtaeopikui";

    /** Words refused anywhere in a name, with any letter repeated: "fuuuck". */
    private static final List<Pattern> ANYWHERE = new ArrayList<>();
    /** Words refused on their own only. */
    private static final Set<String> WORDS = new HashSet<>();

    static {
        try (InputStream in = NameFilter.class.getResourceAsStream("/name-filter.txt");
             BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            boolean anywhere = false;
            for (String line; (line = reader.readLine()) != null; ) {
                line = line.strip();
                if (line.isEmpty() || line.startsWith("#")) continue;
                if (line.startsWith("[")) anywhere = line.equals("[anywhere]");
                // "gg" needs at least two, so Niger stays allowed.
                else if (anywhere) ANYWHERE.add(Pattern.compile(line.replaceAll("(.)(?!\\1)", "$1+")));
                else WORDS.add(line);
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private NameFilter() {}

    /** 400 with a message for the player when the name is not allowed. */
    public static void check(String name) {
        if (UNSEEN.matcher(name).find()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, INVISIBLE);
        if (!allows(name)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, REFUSED);
    }

    public static boolean allows(String name) {
        String plain = latin(name);
        String split = plain.replaceAll("(\\p{Ll})(\\p{Lu})", "$1 $2");
        // '@', '$' and '!' are letters in "a$$hole" and signs in "Go!".
        return Stream.of(plain, split, plain.replaceAll("[@$!]", " ")).allMatch(NameFilter::allowsText);
    }

    private static boolean allowsText(String text) {
        List<String> words = wordsOf(text);
        for (int i = 0; i < words.size(); i++) {
            for (String spelling : spellings(words.get(i))) {
                if (WORDS.contains(spelling) || ANYWHERE.stream().anyMatch(p -> p.matcher(spelling).find())) return false;
            }
            // "Sieg Heil", "14/88", "fu ck": two neighbours that make up exactly one word.
            if (i > 0) {
                String pair = unleet(words.get(i - 1) + words.get(i));
                if (ANYWHERE.stream().anyMatch(p -> p.matcher(pair).matches())
                    || (words.get(i - 1) + words.get(i)).equals("1488")) return false;
            }
        }
        return true;
    }

    /** Without accents, invisible signs and look-alike letters. */
    private static String latin(String name) {
        StringBuilder out = new StringBuilder(Normalizer.normalize(name, Normalizer.Form.NFKD).replaceAll("[\\p{M}\\p{Cf}]", ""));
        for (int i = 0; i < out.length(); i++) {
            int at = LOOKALIKES.indexOf(Character.toLowerCase(out.charAt(i)));
            if (at >= 0) out.setCharAt(i, LATIN.charAt(at));
        }
        return out.toString();
    }

    /** The words of a text, lower case; single letters in a row count as one word ("f.u.c.k"). */
    private static List<String> wordsOf(String text) {
        List<String> words = new ArrayList<>();
        StringBuilder letters = new StringBuilder();
        for (String word : (text.toLowerCase(Locale.ROOT) + " ").split("[^\\p{L}\\p{N}@$!]+", -1)) {
            if (word.length() == 1) {
                letters.append(word);
                continue;
            }
            if (!letters.isEmpty()) words.add(letters.toString());
            letters.setLength(0);
            if (!word.isEmpty()) words.add(word);
        }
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
