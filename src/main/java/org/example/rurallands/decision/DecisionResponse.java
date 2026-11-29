package org.example.rurallands.decision;

import java.time.Instant;
import java.util.UUID;
import org.example.rurallands.review.SuggestedStatus;

/** Officer-facing view of a decision. Never returned to landowners. */
public record DecisionResponse(
        UUID id,
        UUID propertyId,
        DecisionType decision,
        String comment,
        String officerId,
        Instant decidedAt,
        UUID aiReviewId,
        SuggestedStatus aiSuggestedStatus) {

    static DecisionResponse from(PropertyDecision d) {
        return new DecisionResponse(d.getId(), d.getPropertyId(), d.getDecision(), d.getComment(), d.getOfficerId(),
                d.getDecidedAt(), d.getAiReviewId(), d.getAiSuggestedStatus());
    }
}
