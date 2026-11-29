package org.example.rurallands.property;

import java.util.UUID;

/** The property has already been approved or rejected; decisions are terminal. Maps to 409. */
public class PropertyAlreadyDecidedException extends RuntimeException {

    public PropertyAlreadyDecidedException(UUID id) {
        super("Property " + id + " has already been decided.");
    }
}
