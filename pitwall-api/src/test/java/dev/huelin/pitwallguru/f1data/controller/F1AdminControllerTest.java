package dev.huelin.pitwallguru.f1data.controller;

import dev.huelin.pitwallguru.edge.Admins;
import dev.huelin.pitwallguru.f1data.model.Session;
import dev.huelin.pitwallguru.f1data.service.ResultAmendmentService;
import dev.huelin.pitwallguru.f1data.service.ResultIngestionService;
import dev.huelin.pitwallguru.f1data.service.SessionRulingService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.server.ResponseStatusException;

import java.util.NoSuchElementException;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class F1AdminControllerTest {

    private final Admins admins = mock(Admins.class);
    private final ResultAmendmentService amendments = mock(ResultAmendmentService.class);
    private final ResultIngestionService ingestion = mock(ResultIngestionService.class);
    private final F1AdminController controller =
        new F1AdminController(mock(SessionRulingService.class), amendments, ingestion, admins);
    private final UUID user = UUID.randomUUID();

    @Test
    void recheckIsForTheOwnerOnly() {
        doThrow(new ResponseStatusException(HttpStatus.FORBIDDEN)).when(admins).require(user);

        assertThat(statusOfRecheck()).isEqualTo(HttpStatus.FORBIDDEN);
        verifyNoInteractions(amendments, ingestion);
    }

    @Test
    void recheckAlsoClosesASessionWhoseResultsCameLate() {
        when(ingestion.closeLate("2027-05", Session.SessionType.RACE)).thenReturn(true);

        assertThat(controller.recheck(user, "2027-05", Session.SessionType.RACE).changed()).isTrue();
    }

    @Test
    void recheckSaysWhatWentWrong() {
        when(amendments.recheck(any(), any())).thenThrow(new ResourceAccessException("timeout"))
            .thenThrow(new NoSuchElementException("No race")).thenThrow(new IllegalArgumentException("not scored"));

        assertThat(statusOfRecheck()).isEqualTo(HttpStatus.BAD_GATEWAY);
        assertThat(statusOfRecheck()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(statusOfRecheck()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    private HttpStatusCode statusOfRecheck() {
        return catchThrowableOfType(() -> controller.recheck(user, "2027-05", Session.SessionType.RACE),
            ResponseStatusException.class).getStatusCode();
    }
}
