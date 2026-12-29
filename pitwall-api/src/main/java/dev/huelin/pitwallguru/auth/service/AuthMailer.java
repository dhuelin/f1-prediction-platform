package dev.huelin.pitwallguru.auth.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;

import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Sends the password-reset and email-verification links.
 *
 * Provider-agnostic SMTP: set SPRING_MAIL_HOST / _PORT / _USERNAME / _PASSWORD (any
 * transactional mail service's SMTP relay works). Without SPRING_MAIL_HOST Spring
 * creates no JavaMailSender and this class only logs that a mail was skipped, so
 * local development and tests need no mail server.
 *
 * Failures are logged, never thrown: "forgot password" must answer the same whether
 * or not the address exists or the mail relay is up. Mail goes out on a background
 * thread after the surrounding transaction commits, so a slow relay neither holds a
 * DB connection nor reveals (by response time) whether an account exists, and a
 * rolled-back token is never mailed. One mail per address per minute stops anyone
 * from flooding a victim's inbox or burning the SMTP quota.
 */
@Component
public class AuthMailer {

    private static final Logger log = LoggerFactory.getLogger(AuthMailer.class);

    private final ObjectProvider<JavaMailSender> mailSender;
    private final String webBaseUrl;
    private final String from;
    private final String supportEmail;
    private final boolean configured;
    private final ExecutorService executor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "auth-mailer");
        t.setDaemon(true);
        return t;
    });
    static final Duration COOLDOWN = Duration.ofSeconds(60);
    private final Map<String, Instant> lastSent = new ConcurrentHashMap<>();

    public AuthMailer(ObjectProvider<JavaMailSender> mailSender,
                      @Value("${app.web-base-url}") String webBaseUrl,
                      @Value("${app.mail-from}") String from,
                      @Value("${app.support-email}") String supportEmail,
                      // Compose passes SPRING_MAIL_HOST="" when unset; treat blank as "no mail server".
                      @Value("${spring.mail.host:}") String mailHost) {
        this.mailSender = mailSender;
        this.configured = mailHost != null && !mailHost.isBlank();
        this.webBaseUrl = webBaseUrl.replaceAll("/+$", "");
        this.from = from;
        this.supportEmail = supportEmail;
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

    public boolean isConfigured() {
        return configured;
    }

    /** Another mail went to this address a moment ago, so the next one would be skipped. */
    public boolean isCoolingDown(String to) {
        Instant previous = lastSent.get(to.toLowerCase(Locale.ROOT));
        return previous != null && previous.plus(COOLDOWN).isAfter(Instant.now());
    }

    /** Tells support that players reported names (#387). Without the names: they are other people's text. */
    public boolean sendNameReports(int count) {
        return send(supportEmail, "Reported names on Pitwall Guru", """
            New reports of offensive names: %d

            Reset or keep the names here:
            %s
            """.formatted(count, webBaseUrl + "/admin/names"));
    }

    String link(String path, String rawToken) {
        return webBaseUrl + path + "?token=" + URLEncoder.encode(rawToken, StandardCharsets.UTF_8);
    }

    /** False when nothing goes out: no mail server, or another mail to this address a moment ago. */
    private boolean send(String to, String subject, String body) {
        JavaMailSender sender = configured ? mailSender.getIfAvailable() : null;
        if (sender == null) {
            log.warn("No mail server configured (SPRING_MAIL_HOST); skipped '{}'", subject);
            return false;
        }
        if (isCoolingDown(to)) {
            log.info("Skipped '{}': another mail went to this address under {}s ago", subject, COOLDOWN.toSeconds());
            return false;
        }
        lastSent.put(to.toLowerCase(Locale.ROOT), Instant.now());
        Runnable task = () -> deliver(sender, to, subject, body);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    executor.execute(task);
                }
            });
        } else {
            executor.execute(task);
        }
        return true;
    }

    private void deliver(JavaMailSender sender, String to, String subject, String body) {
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
