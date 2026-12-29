package dev.huelin.pitwallguru.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.aop.interceptor.AsyncUncaughtExceptionHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

import java.util.concurrent.Executor;
import org.springframework.scheduling.annotation.AsyncConfigurer;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Scheduling (the OpenF1 and Jolpica pollers) and asynchronous event delivery.
 *
 * The F1 data events (SessionCompleteEvent, RaceResultFinalEvent,
 * ResultAmendedEvent) used to cross RabbitMQ, with one queue per consuming
 * domain and a dead-letter queue behind each. Their listeners are now
 * {@code @Async @EventListener}: each runs on {@link #eventExecutor()},
 * independently of the publisher and of each other.
 *
 * Both pools are declared here on purpose. The WebSocket broker registers
 * executors and a scheduler of its own, and with those present Spring Boot
 * creates neither its default task executor nor its scheduler: {@code @Async}
 * would fall back to a new thread per event, and the pollers would share the
 * broker's heartbeat scheduler.
 *
 * What is given up: durability. An event in flight during a restart is lost,
 * and a handler that throws is logged here instead of being parked on a .dlq
 * queue. Scoring does not depend on it: SessionScoringService finds sessions
 * that were never scored and scores them (#375).
 */
@Configuration
@EnableScheduling
@EnableAsync
public class AsyncEventsConfig implements AsyncConfigurer {

    private static final Logger log = LoggerFactory.getLogger(AsyncEventsConfig.class);

    /** Runs the {@code @Async} event listeners. Bounded: events are rare. */
    @Bean
    public ThreadPoolTaskExecutor eventExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(2);
        executor.setMaxPoolSize(4);
        executor.setQueueCapacity(200);
        executor.setThreadNamePrefix("event-");
        return executor;
    }

    @Override
    public Executor getAsyncExecutor() {
        return eventExecutor();
    }

    /**
     * Runs the {@code @Scheduled} pollers (calendar, qualifying, live race,
     * amendments). Picked by its name, taskScheduler, over the broker's own.
     */
    @Bean
    public ThreadPoolTaskScheduler taskScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(4);
        scheduler.setThreadNamePrefix("poller-");
        return scheduler;
    }

    @Override
    public AsyncUncaughtExceptionHandler getAsyncUncaughtExceptionHandler() {
        return (ex, method, params) -> log.error("Async handler {}.{} failed for {}",
            method.getDeclaringClass().getSimpleName(), method.getName(),
            params.length > 0 ? params[0] : "(no args)", ex);
    }
}
