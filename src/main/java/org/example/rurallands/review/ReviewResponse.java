package org.example.rurallands.review;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** API view of an AI review. {@code result} is null when no valid model output was obtained. */
public record ReviewResponse(
        UUID id,
        UUID propertyId,
        String modelName,
        String promptVersion,
        SuggestedStatus suggestedStatus,
        ReviewResult result,
        List<String> warnings,
        int attempts,
        Instant createdAt) {
}
