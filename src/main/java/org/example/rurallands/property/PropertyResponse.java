package org.example.rurallands.property;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record PropertyResponse(
        UUID id,
        String title,
        BigDecimal areaHectares,
        double latitude,
        double longitude,
        String cropType,
        String description,
        PropertyStatus status,
        Instant createdAt) {

    static PropertyResponse from(Property p) {
        return new PropertyResponse(p.getId(), p.getTitle(), p.getAreaHectares(),
                p.getLocation().getY(), p.getLocation().getX(),
                p.getCropType(), p.getDescription(), p.getStatus(), p.getCreatedAt());
    }
}
