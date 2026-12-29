package dev.huelin.pitwallguru.analytics.usage;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Counts usage from the requests the apps make anyway (#351): no analytics SDK,
 * nothing extra sent by or stored on the device, and app builds already
 * installed count too.
 *
 * A person counts once per day, platform and metric. What has been counted
 * today is remembered in memory, so all but a handful of requests per person
 * and day cost no query. After a restart a feature can count someone a second
 * time that day; active people cannot, the database keeps those unique.
 */
@Configuration
public class UsageInterceptor implements HandlerInterceptor, WebMvcConfigurer {

    private static final Logger log = LoggerFactory.getLogger(UsageInterceptor.class);

    private record Seen(UUID userId, String platform, Metric metric) {}

    /** excluded: accounts that are not counted, see UsageStore.recordActive. */
    private record Day(LocalDate date, Set<Seen> seen, Set<UUID> excluded) {}

    private final UsageStore store;
    private volatile Day today = new Day(LocalDate.MIN, Set.of(), Set.of());

    public UsageInterceptor(UsageStore store) {
        this.store = store;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this);
    }

    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response,
                                Object handler, Exception ex) {
        // Set by EdgeFilter from the verified token; absent on public endpoints.
        String user = request.getHeader("X-User-Id");
        Platform platform = Platform.of(request.getHeader(HttpHeaders.USER_AGENT));
        if (user == null || platform == null || ex != null || response.getStatus() >= 400) return;
        try {
            count(UUID.fromString(user), platform, metricOf(request));
        } catch (RuntimeException e) {
            // Statistics must never get in the way of the request they count.
            log.warn("usage: could not count a request: {}", e.toString());
        }
    }

    private static Metric metricOf(HttpServletRequest request) {
        if (request.getAttribute(Metric.NOT_A_USE) != null) return null;
        Object route = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
        return Metric.BY_ROUTE.get(request.getMethod() + " " + route);
    }

    private void count(UUID userId, Platform platform, Metric feature) {
        Day day = currentDay();
        once(day, new Seen(userId, platform.name(), Metric.ACTIVE), () -> {
            if (!store.recordActive(day.date(), userId, platform)) day.excluded().add(userId);
        });
        if (feature == null || day.excluded().contains(userId)) return;
        for (String key : List.of(platform.name(), UsageStore.ALL)) {
            once(day, new Seen(userId, key, feature), () -> store.increment(day.date(), key, feature));
        }
    }

    /** Runs the write unless it has been done today. If it fails, the next request tries again. */
    private static void once(Day day, Seen key, Runnable write) {
        if (!day.seen().add(key)) return;
        try {
            write.run();
        } catch (RuntimeException e) {
            day.seen().remove(key);
            throw e;
        }
    }

    private Day currentDay() {
        LocalDate date = LocalDate.now(ZoneOffset.UTC);
        Day day = today;
        if (day.date().equals(date)) return day;
        synchronized (this) {
            if (!today.date().equals(date)) today = new Day(date, ConcurrentHashMap.newKeySet(), ConcurrentHashMap.newKeySet());
            return today;
        }
    }
}
