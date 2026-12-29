package dev.huelin.pitwallguru.auth;

import dev.huelin.pitwallguru.auth.service.AuthMailer;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class AuthMailerTest {

    @SuppressWarnings("unchecked")
    private AuthMailer mailer(JavaMailSender sender) {
        ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(sender);
        return new AuthMailer(provider, "https://pitwall.guru/", "Pitwall Guru <no-reply@pitwall.guru>", "support@pitwall.guru", "smtp.example.com");
    }

    @Test
    void passwordReset_sendsLinkToWebResetPage() {
        JavaMailSender sender = mock(JavaMailSender.class);
        mailer(sender).sendPasswordReset("a@example.com", "tok en");
        ArgumentCaptor<SimpleMailMessage> msg = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(sender, timeout(2000)).send(msg.capture());
        assertThat(msg.getValue().getTo()).containsExactly("a@example.com");
        assertThat(msg.getValue().getText()).contains("https://pitwall.guru/reset-password?token=tok+en");
    }

    @Test
    void noMailServer_skipsWithoutError() {
        mailer(null).sendEmailVerification("a@example.com", "t");
    }

    @Test
    @SuppressWarnings("unchecked")
    void blankMailHost_skipsEvenIfSenderExists() {
        JavaMailSender sender = mock(JavaMailSender.class);
        ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(sender);
        new AuthMailer(provider, "https://pitwall.guru", "x@pitwall.guru", "support@pitwall.guru", "").sendPasswordReset("a@example.com", "t");
        verifyNoInteractions(sender);
    }

    @Test
    void relayFailure_isSwallowed() {
        JavaMailSender sender = mock(JavaMailSender.class);
        doThrow(new MailSendException("down")).when(sender).send(any(SimpleMailMessage.class));
        mailer(sender).sendPasswordReset("a@example.com", "t");
    }

    @Test
    void secondMailToSameAddressWithinCooldown_isSkipped() {
        JavaMailSender sender = mock(JavaMailSender.class);
        AuthMailer m = mailer(sender);
        m.sendPasswordReset("Same@Example.com", "t1");
        m.sendPasswordReset("same@example.com", "t2");
        verify(sender, timeout(2000).times(1)).send(any(SimpleMailMessage.class));
        verify(sender, after(300).times(1)).send(any(SimpleMailMessage.class));
    }

    @Test
    void coolingDownOnlyAfterAMailWentToThatAddress() {
        AuthMailer m = mailer(mock(JavaMailSender.class));
        assertThat(m.isCoolingDown("a@example.com")).isFalse();
        m.sendEmailVerification("A@example.com", "t");
        assertThat(m.isCoolingDown("a@example.com")).isTrue();
        assertThat(m.isCoolingDown("b@example.com")).isFalse();
    }
}
