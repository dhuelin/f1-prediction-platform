package com.f1predict;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Single entry point for the Pitwall Guru backend.
 *
 * Everything runs in this one process: auth, league, prediction, scoring,
 * notification, analytics and F1 data (the OpenF1/Jolpica pollers and the
 * live-race WebSocket), plus what the api-gateway used to do (JWT check, CORS,
 * rate limit; see com.f1predict.edge). Each domain keeps its own package under
 * com.f1predict.*; domains talk through Spring application events and the
 * *Directory/*Lookup interfaces, not over a network.
 */
@SpringBootApplication
public class PitwallApiApplication {
    public static void main(String[] args) {
        SpringApplication.run(PitwallApiApplication.class, args);
    }
}
