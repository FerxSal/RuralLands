package org.example.rurallands.review;

import java.util.UUID;

public class ReviewNotFoundException extends RuntimeException {

    public ReviewNotFoundException(UUID propertyId) {
        super("No AI review exists for property " + propertyId);
    }
}
