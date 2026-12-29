package dev.huelin.pitwallguru.auth.exception;

public class InvalidTokenException extends RuntimeException {
    public InvalidTokenException() { super("Invalid or expired token"); }
}
