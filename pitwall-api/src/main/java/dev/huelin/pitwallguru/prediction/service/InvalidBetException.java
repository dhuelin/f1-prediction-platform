package dev.huelin.pitwallguru.prediction.service;

/** A bet the user can fix; its message is shown to them and names the bet. */
public class InvalidBetException extends IllegalArgumentException {
    public InvalidBetException(String message) {
        super(message);
    }
}
