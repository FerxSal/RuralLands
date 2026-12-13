package org.example.rurallands.property;

import java.util.UUID;

/** The property is no longer open for edits (already approved or rejected). Maps to 409. */
public class PropertyNotEditableException extends RuntimeException {

    public PropertyNotEditableException(UUID id) {
        super("Property " + id + " can no longer be edited.");
    }
}
