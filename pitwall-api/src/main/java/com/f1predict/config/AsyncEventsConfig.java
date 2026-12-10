package com.f1predict.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.aop.interceptor.AsyncUncaughtExceptionHandler;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.AsyncConfigurer;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Scheduling (the OpenF1 and Jolpica pollers) and asynchronous event delivery.
 *
 * The F1 data events (SessionCompleteEvent, RaceResultFinalEvent,
 * ResultAmendedEvent) used to cross RabbitMQ, with one queue per consuming
 * domain and a dead-letter queue behind each. Their listeners are now
 * {@code @Async @EventListener}: each runs on Spring Boot's
 * applicationTaskExecutor, independently of the publisher and of each other.
 *
 * What is given up: durability. An event in flight during a restart is lost,
 * and a handler that throws is logged here instead of being parked on a .dlq
 * queue. Neither was retried automatically before either; at launch scale a
 * log line is the more useful place for it.
 */
@Configuration
@EnableScheduling
@EnableAsync
public class AsyncEventsConfig implements AsyncConfigurer {

    private static final Logger log = LoggerFactory.getLogger(AsyncEventsConfig.class);

    @Override
    public AsyncUncaughtExceptionHandler getAsyncUncaughtExceptionHandler() {
        return (ex, method, params) -> log.error("Async handler {}.{} failed for {}",
            method.getDeclaringClass().getSimpleName(), method.getName(),
            params.length > 0 ? params[0] : "(no args)", ex);
    }
}
