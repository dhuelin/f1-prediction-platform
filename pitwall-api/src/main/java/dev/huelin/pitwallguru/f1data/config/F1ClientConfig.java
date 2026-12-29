package dev.huelin.pitwallguru.f1data.config;

import dev.huelin.pitwallguru.f1data.client.JolpicaClient;
import dev.huelin.pitwallguru.f1data.client.OpenF1Client;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

@Configuration
public class F1ClientConfig {

    /** Live feed. Absent in a season simulation, so nothing can reach live Jolpica there. */
    @Bean
    @Profile("!sim")
    public JolpicaClient jolpicaClient(@Value("${f1.jolpica.base-url}") String baseUrl) {
        return new JolpicaClient(baseUrl);
    }

    @Bean
    public OpenF1Client openF1Client(@Value("${f1.openf1.base-url}") String baseUrl,
                                     @Value("${f1.openf1.username:}") String username,
                                     @Value("${f1.openf1.password:}") String password) {
        return new OpenF1Client(baseUrl, username, password);
    }
}
