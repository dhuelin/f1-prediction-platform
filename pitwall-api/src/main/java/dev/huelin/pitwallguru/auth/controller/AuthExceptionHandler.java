package dev.huelin.pitwallguru.auth.controller;

import dev.huelin.pitwallguru.auth.exception.EmailAlreadyExistsException;
import dev.huelin.pitwallguru.auth.exception.InvalidCredentialsException;
import dev.huelin.pitwallguru.auth.exception.InvalidTokenException;
import dev.huelin.pitwallguru.auth.exception.UsernameAlreadyExistsException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;
import java.util.Map;

/**
 * Scoped to the auth domain's controllers.
 *
 * Was one of three classes all named GlobalExceptionHandler — component scanning
 * derives the bean name from the simple class name, so sharing a context made
 * startup fail with a ConflictingBeanDefinitionException. basePackages keeps each
 * advice applying only to its own controllers, exactly as it did when these were
 * separate services; without it every domain would silently inherit the others'
 * exception mappings.
 */
@RestControllerAdvice(basePackages = "dev.huelin.pitwallguru.auth.controller")
public class AuthExceptionHandler {

    @ExceptionHandler(EmailAlreadyExistsException.class)
    public ResponseEntity<Map<String, String>> handleEmailConflict(EmailAlreadyExistsException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
            .body(Map.of("field", "email", "message", ex.getMessage()));
    }

    @ExceptionHandler(UsernameAlreadyExistsException.class)
    public ResponseEntity<Map<String, String>> handleUsernameConflict(UsernameAlreadyExistsException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
            .body(Map.of("field", "username", "message", ex.getMessage()));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, String>> handleDataIntegrityViolation(DataIntegrityViolationException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
            .body(Map.of("field", "unknown", "message", "A record with the provided details already exists."));
    }

    @ExceptionHandler(java.util.NoSuchElementException.class)
    public ResponseEntity<Map<String, String>> handleNotFound(java.util.NoSuchElementException ex) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
            .body(Map.of("message", ex.getMessage()));
    }

    /** With its message: Spring Boot's own error body leaves it out. */
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> handleStatus(ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode())
            .body(Map.of("message", ex.getReason() == null ? "" : ex.getReason()));
    }

    @ExceptionHandler({InvalidCredentialsException.class, InvalidTokenException.class})
    public ResponseEntity<Map<String, String>> handleUnauthorized(RuntimeException ex) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
            .body(Map.of("message", ex.getMessage()));
    }
}
