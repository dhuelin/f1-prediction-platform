package dev.huelin.pitwallguru.analytics.usage;

import dev.huelin.pitwallguru.prediction.controller.PredictionController;
import dev.huelin.pitwallguru.prediction.dto.BonusBetRequest;
import dev.huelin.pitwallguru.prediction.dto.ReplaceBetsRequest;
import dev.huelin.pitwallguru.prediction.model.BetType;
import dev.huelin.pitwallguru.prediction.service.PredictionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.servlet.HandlerMapping;

import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class UsageInterceptorTest {

    private final UUID user = UUID.randomUUID();
    private final UsageStore store = mock(UsageStore.class);
    private final UsageInterceptor interceptor = new UsageInterceptor(store);

    @BeforeEach
    void everyoneIsCounted() {
        when(store.recordActive(any(), any(), any())).thenReturn(true);
    }

    /** The apps replace the bets with every save of the picks, mostly with an empty list. */
    @Test
    void savingPicksWithoutBetsIsNotABet() {
        saveBets(List.of());
        verify(store, never()).increment(any(), any(), any());

        saveBets(List.of(new BonusBetRequest(BetType.values()[0], 5, "VER")));
        verify(store).increment(any(), eq("WEB"), eq(Metric.BETS_SAVED));
        verify(store).increment(any(), eq("ALL"), eq(Metric.BETS_SAVED));
    }

    @Test
    void countsOncePerDayButRetriesAfterAFailedWrite() {
        when(store.recordActive(any(), any(), any())).thenThrow(new IllegalStateException("db down")).thenReturn(true);

        for (int i = 0; i < 4; i++) finish(request("GET", "/auth/me"));

        verify(store, times(2)).recordActive(any(), eq(user), eq(Platform.WEB));
    }

    @Test
    void featuresOfSomeoneWhoObjectedAreNotCounted() {
        when(store.recordActive(any(), any(), any())).thenReturn(false);

        finish(request("POST", "/leagues"));
        finish(request("POST", "/leagues"));

        verify(store, never()).increment(any(), any(), any());
    }

    private void saveBets(List<BonusBetRequest> bets) {
        MockHttpServletRequest request = request("PUT", "/predictions/{raceId}/bets");
        new PredictionController(mock(PredictionService.class))
            .replaceBets("2027-01", user, "RACE", new ReplaceBetsRequest(bets), request);
        finish(request);
    }

    private MockHttpServletRequest request(String method, String route) {
        MockHttpServletRequest request = new MockHttpServletRequest(method, route);
        request.addHeader("X-User-Id", user.toString());
        request.addHeader("User-Agent", "Mozilla/5.0");
        request.setAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE, route);
        return request;
    }

    private void finish(MockHttpServletRequest request) {
        interceptor.afterCompletion(request, new MockHttpServletResponse(), this, null);
    }
}
