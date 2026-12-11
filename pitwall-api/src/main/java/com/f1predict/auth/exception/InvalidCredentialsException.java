package com.f1predict.auth.exception;

public class InvalidCredentialsException extends RuntimeException {
    public InvalidCredentialsException() { super("Invalid credentials"); }
    public InvalidCredentialsException(String message) { super(message); }
}
