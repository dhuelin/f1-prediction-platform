package com.f1predict.edge;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.net.URI;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * The edge as it is wired in the running app: CORS filter, then EdgeFilter,
 * then Spring Security and the controllers. EdgeFilterTest covers the filter's
 * rules on their own; this covers the order and the configuration.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class EdgeWiringTest {

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    private static final String WEB_APP = "https://app.pitwall.guru";

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;

    @Test
    void unauthorisedAnswerCarriesCorsHeadersForTheWebApp() throws Exception {
        mockMvc.perform(get("/leagues/mine").header("Origin", WEB_APP))
            .andExpect(status().isUnauthorized())
            .andExpect(header().string("Access-Control-Allow-Origin", WEB_APP));
    }

    @Test
    void preflightIsAnsweredWithoutAToken() throws Exception {
        mockMvc.perform(options("/leagues")
                .header("Origin", WEB_APP)
                .header("Access-Control-Request-Method", "POST"))
            .andExpect(status().isOk())
            .andExpect(header().string("Access-Control-Allow-Origin", WEB_APP));
    }

    @Test
    void preflightFromAnUnknownOriginIsRefused() throws Exception {
        mockMvc.perform(options("/leagues")
                .header("Origin", "https://evil.example")
                .header("Access-Control-Request-Method", "POST"))
            .andExpect(status().isForbidden());
    }

    @Test
    void encodedPathIsStillProtected() throws Exception {
        mockMvc.perform(get(URI.create("/%70redictions/R1")))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void userIdComesFromTheTokenNotTheClient() throws Exception {
        String body = mockMvc.perform(post("/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"edge@example.com","username":"edgeuser","password":"securepass123"}
                    """))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String token = objectMapper.readTree(body).get("accessToken").asText();

        mockMvc.perform(get("/auth/me")
                .header("Authorization", "Bearer " + token)
                .header("X-User-Id", "00000000-0000-0000-0000-000000000000"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.email").value("edge@example.com"));
    }

    @Test
    void tokenStopsWorkingOnceTheAccountIsDeleted() throws Exception {
        String body = mockMvc.perform(post("/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"gone@example.com","username":"goneuser","password":"securepass123"}
                    """))
            .andExpect(status().isCreated())
            .andReturn().getResponse().getContentAsString();
        String token = objectMapper.readTree(body).get("accessToken").asText();

        mockMvc.perform(delete("/auth/me").header("Authorization", "Bearer " + token))
            .andExpect(status().is2xxSuccessful());

        mockMvc.perform(get("/auth/me").header("Authorization", "Bearer " + token))
            .andExpect(status().isUnauthorized());
    }
}
