package dev.huelin.pitwallguru.names;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class NameFilterTest {

    @ParameterizedTest
    @ValueSource(strings = {
        "fuck Ferrari", "FuuuckMax", "fuuck", "f.u.c.k", "f u c k", "Fück", "H1tler", "xXhitlerXx", "a$$hole", "SiegHeil",
        "Nazi", "Nazi88", "BigNazi", "big_nazi", "1488", "Hurensohn77", "p0rn", "enculé", "ｆｕｃｋ", "fu\u200Bck",
        "Sieg Heil", "sieg_heil", "14/88", "ass hole", "fu ck", "shithead", "bullshit", "niigger", "fu\u0441k", "n\u0430zi", "h\u0131tler",
        "Go!Penis", "f@gg0t"
    })
    void refusesOffensiveNames(String name) {
        assertThat(NameFilter.allows(name)).as(name).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "Max", "Dick Johnson", "Scunthorpe United", "Grape", "The Therapists", "Ignazio", "Nigeria", "Niger", "Hancock",
        "Essex Racing", "Penistone FC", "Cumberland", "455", "Team 88", "Max33", "Kike", "Shitara", "Putnam", "Montenegro",
        "Player 482913", "League 482913", "Office racers", "Zürich Paddock", "Müller", "Ça va", "日本", "🏎️🏁", "A B C D", "Fickle", "Class Hole 9",
        "Go Max!", "!!!", "Пётр", "Νίκος", "Who are we", "Assen Racing", "Sussex", "Bass Holers", "14 Alonso", "Lewis 44"
    })
    void allowsOrdinaryNames(String name) {
        assertThat(NameFilter.allows(name)).as(name).isTrue();
    }
}
