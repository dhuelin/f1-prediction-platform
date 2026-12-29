package dev.huelin.pitwallguru.auth.service;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class LoginThrottleTest {

    @Test
    void addressesInOneIpv6NetworkShareALimit() {
        LoginThrottle throttle = new LoginThrottle();
        for (int i = 0; i < 10; i++) {
            assertThat(throttle.allow("a@example.com", "2001:db8:1:2::" + i)).isTrue();
        }
        assertThat(throttle.allow("A@example.com ", "2001:db8:1:2::ff")).isFalse();
        assertThat(throttle.allow("a@example.com", "2001:db8:1:3::1")).isTrue();
        assertThat(throttle.allow("a@example.com", "203.0.113.9")).isTrue();
    }
}
