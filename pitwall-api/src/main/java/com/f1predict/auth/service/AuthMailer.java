package com.f1predict.auth.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/**
 * Sends the password-reset and email-verification links.
 *
 * Provider-agnostic SMTP: set SPRING_MAIL_HOST / _PORT / _USERNAME / _PASSWORD (any
 * transactional mail service's SMTP relay works). Without SPRING_MAIL_HOST Spring
 * creates no JavaMailSender and this class only logs that a mail was skipped, so
 * local development and tests need no mail server.
 *
 * Failures are logged, never thrown: "forgot password" must answer the same whether
 * or not the address exists or the mail relay is up.
 */
@Component
public class AuthMailer {

    private static final Logger log = LoggerFactory.getLogger(AuthMailer.class);

    private final ObjectProvider<JavaMailSender> mailSender;
    private final String webBaseUrl;
    private final String from;
    private final boolean configured;

    public AuthMailer(ObjectProvider<JavaMailSender> mailSender,
                      @Value("${app.web-base-url}") String webBaseUrl,
                      @Value("${app.mail-from}") String from,
                      // Compose passes SPRING_MAIL_HOST="" when unset; treat blank as "no mail server".
                      @Value("${spring.mail.host:}") String mailHost) {
        this.mailSender = mailSender;
        this.configured = mailHost != null && !mailHost.isBlank();
        this.webBaseUrl = webBaseUrl.replaceAll("/+$", "");
        this.from = from;
    }

    public void sendPasswordReset(String to, String rawToken) {
        send(to, "Reset your Pitwall Guru password", """
            Someone asked to reset the password of your Pitwall Guru account.

            Choose a new password here (the link works for 15 minutes):
            %s

            If this wasn't you, ignore this email. Your password stays the same.
            """.formatted(link("/reset-password", rawToken)));
    }

    public void sendEmailVerification(String to, String rawToken) {
        send(to, "Confirm your email for Pitwall Guru", """
            Welcome to Pitwall Guru!

            Confirm your email address here (the link works for 24 hours):
            %s
            """.formatted(link("/verify-email", rawToken)));
    }

    String link(String path, String rawToken) {
        return webBaseUrl + path + "?token=" + URLEncoder.encode(rawToken, StandardCharsets.UTF_8);
    }

    private void send(String to, String subject, String body) {
        JavaMailSender sender = configured ? mailSender.getIfAvailable() : null;
        if (sender == null) {
            log.warn("No mail server configured (SPRING_MAIL_HOST); skipped '{}'", subject);
            return;
        }
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(to);
        message.setSubject(subject);
        message.setText(body);
        try {
            sender.send(message);
        } catch (MailException e) {
            log.error("Failed to send '{}': {}", subject, e.toString());
        }
    }
}
