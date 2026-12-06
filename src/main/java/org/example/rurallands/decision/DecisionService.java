package org.example.rurallands.decision;

import java.util.List;
import java.util.UUID;
import org.example.rurallands.property.Caller;
import org.example.rurallands.property.PropertyAlreadyDecidedException;
import org.example.rurallands.property.PropertyNotFoundException;
import org.example.rurallands.property.PropertyRepository;
import org.example.rurallands.review.AiReviewRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Officer decisions. The AI review is informational: it is snapshotted when present, never required, never consulted
 * to allow or refuse a decision.
 */
@Service
public class DecisionService {

    private static final Logger log = LoggerFactory.getLogger(DecisionService.class);

    private final PropertyRepository properties;
    private final PropertyDecisionRepository decisions;
    private final AiReviewRepository aiReviews;

    DecisionService(PropertyRepository properties, PropertyDecisionRepository decisions, AiReviewRepository aiReviews) {
        this.properties = properties;
        this.decisions = decisions;
        this.aiReviews = aiReviews;
    }

    /**
     * Records the decision and moves the property status in ONE transaction. The property row is locked first
     * ({@code FOR UPDATE}), so two simultaneous decisions queue: the first wins, the second sees a decided property (409).
     * UNIQUE(property_id) on the history table is the database backstop.
     */
    @Transactional
    public DecisionResponse decide(UUID propertyId, DecisionRequest request, Caller caller) {
        requireOfficer(caller);
        var comment = validatedComment(request);

        var property = properties.findByIdForUpdate(propertyId)
                .orElseThrow(() -> new PropertyNotFoundException(propertyId));

        // Conflict of interest: compared on the authenticated subject, so holding both roles does not help.
        // Legacy properties (no owner) can be decided by any officer.
        if (property.getOwnerId() != null && property.getOwnerId().equals(caller.subject())) {
            throw new AccessDeniedException("You cannot decide a property you registered.");
        }

        property.decide(request.decision().resultingStatus()); // 409 if not SUBMITTED

        var latestAi = aiReviews.findFirstByPropertyIdOrderByCreatedAtDesc(propertyId);
        var saved = decisions.saveAndFlush(new PropertyDecision(propertyId, request.decision(), caller.subject(), comment,
                latestAi.map(r -> r.getId()).orElse(null), latestAi.map(r -> r.getSuggestedStatus()).orElse(null)));
        log.info("Property decided property={} decision={} aiSnapshot={}", propertyId, request.decision(), latestAi.isPresent());
        return DecisionResponse.from(saved);
    }

    /** Decision history, newest first (corrections may precede a final decision). Officers only. */
    @Transactional(readOnly = true)
    public List<DecisionResponse> history(UUID propertyId, Caller caller) {
        requireOfficer(caller);
        if (!properties.existsById(propertyId)) {
            throw new PropertyNotFoundException(propertyId);
        }
        return decisions.findByPropertyIdOrderByDecidedAtDesc(propertyId).stream().map(DecisionResponse::from).toList();
    }

    /** Defence in depth behind the URL rule. */
    private static void requireOfficer(Caller caller) {
        if (!caller.officer()) {
            throw new AccessDeniedException("Decisions are available to registry officers only.");
        }
    }

    /** Same rules as the request validation, so the service stays safe if called from elsewhere. */
    private static String validatedComment(DecisionRequest request) {
        if (request.decision() == null) {
            throw new InvalidDecisionException("A decision is required.");
        }
        if (request.comment() != null && request.comment().length() > DecisionRequest.MAX_COMMENT) {
            throw new InvalidDecisionException("The comment must be at most " + DecisionRequest.MAX_COMMENT + " characters.");
        }
        var comment = request.normalizedComment();
        if (request.decision() != DecisionType.APPROVED
                && (comment == null || comment.length() < DecisionRequest.MIN_REJECTION_COMMENT)) {
            throw new InvalidDecisionException("A rejection or correction request requires evidence of at least "
                    + DecisionRequest.MIN_REJECTION_COMMENT + " characters.");
        }
        return comment;
    }
}
