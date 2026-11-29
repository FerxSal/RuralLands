package org.example.rurallands.decision;

/** The decision itself is not acceptable (e.g. a rejection without a proper comment). Maps to 400. */
public class InvalidDecisionException extends RuntimeException {

    public InvalidDecisionException(String message) {
        super(message);
    }
}
