package dev.huelin.pitwallguru.analytics.usage;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class UsageReportServiceTest {

    private static final LocalDate MONDAY = LocalDate.of(2027, 3, 1);
    private final UUID ann = UUID.randomUUID();
    private final UUID ben = UUID.randomUUID();

    @Test
    void cohortCountsWhoCameBackInEachWeekAfterSigningUp() {
        var cohort = UsageReportService.cohorts(MONDAY, MONDAY.plusWeeks(6), MONDAY.minusDays(1),
            Map.of(ann, MONDAY, ben, MONDAY.plusDays(6)),
            Map.of(ann, Set.of(MONDAY, MONDAY.plusDays(7), MONDAY.plusDays(8)),
                   // The sign-up day itself is not coming back.
                   ben, Set.of(MONDAY.plusDays(6), MONDAY.plusDays(7)))).get(0);

        assertThat(cohort.signUps()).isEqualTo(2);
        assertThat(cohort.returned()).containsExactly(2, 1, 0, 0);
    }

    @Test
    void weeksThatAreNotOverAreUnknownNotZero() {
        // Sunday's accounts reach day 7 on the second Sunday (MONDAY + 13).
        var onThatSunday = UsageReportService.cohorts(MONDAY, MONDAY.plusDays(13), MONDAY,
            Map.of(ann, MONDAY), Map.of()).get(0);
        var dayAfter = UsageReportService.cohorts(MONDAY, MONDAY.plusDays(14), MONDAY,
            Map.of(ann, MONDAY), Map.of()).get(0);

        assertThat(onThatSunday.returned()).containsExactly(null, null, null, null);
        assertThat(dayAfter.returned()).containsExactly(0, null, null, null);
    }

    @Test
    void weeksBeforeCountingBeganAreUnknown() {
        var cohort = UsageReportService.cohorts(MONDAY, MONDAY.plusWeeks(6), MONDAY.plusDays(8),
            Map.of(ann, MONDAY), Map.of()).get(0);

        assertThat(cohort.returned()).containsExactly(null, 0, 0, 0);
    }

    @Test
    void funnelCountsEachStepOnItsOwnPerWeekAndSource() {
        UUID cat = UUID.randomUUID();
        Map<UUID, Integer> races = Map.of(ann, 1, ben, 3);
        Set<UUID> inLeague = Set.of(ben, cat);

        var weeks = UsageReportService.funnelWeeks(MONDAY, MONDAY.plusDays(9),
            Map.of(ann, MONDAY, ben, MONDAY.plusDays(6), cat, MONDAY.plusDays(7)), races, inLeague);
        var sources = UsageReportService.funnelSources(Set.of(ann, ben, cat),
            Map.of(cat, SignUpSource.REDDIT), races, inLeague);

        assertThat(weeks).containsExactly(
            new UsageReport.FunnelWeek(MONDAY, new UsageReport.Funnel(2, 2, 1, 1)),
            new UsageReport.FunnelWeek(MONDAY.plusWeeks(1), new UsageReport.Funnel(1, 0, 1, 0)));
        // Unknown comes last, however many there are.
        assertThat(sources).containsExactly(
            new UsageReport.FunnelSource(SignUpSource.REDDIT, new UsageReport.Funnel(1, 0, 1, 0)),
            new UsageReport.FunnelSource(null, new UsageReport.Funnel(2, 2, 1, 1)));
    }

    @Test
    void aSourceThatIsNotOnTheListIsOther() {
        assertThat(SignUpSource.of("reddit")).isEqualTo(SignUpSource.REDDIT);
        assertThat(SignUpSource.of("my-name@example.com")).isEqualTo(SignUpSource.OTHER);
    }

    @Test
    void platformComesFromTheUserAgent() {
        assertThat(Platform.of("Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)")).isEqualTo(Platform.WEB);
        assertThat(Platform.of("PitwallGuru/108 CFNetwork/3826.500.131 Darwin/25.0.0")).isEqualTo(Platform.IOS);
        assertThat(Platform.of("okhttp/4.12.0")).isEqualTo(Platform.ANDROID);
        assertThat(Platform.of("curl/8.5.0")).isNull();
        assertThat(Platform.of(null)).isNull();
    }
}
