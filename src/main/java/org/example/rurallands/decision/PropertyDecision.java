package org.example.rurallands.decision;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.example.rurallands.review.SuggestedStatus;
import org.hibernate.annotations.Immutable;

/** One row of the decision audit trail. Immutable in the application and append-only in the database (V6 trigger). */
@Entity
@Immutable
@Table(name = "property_decision")
public class PropertyDecision {

    @Id
    private UUID id;

    @Column(name = "property_id", nullable = false, updatable = false)
    private UUID propertyId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false)
    private DecisionType decision;

    @Column(name = "officer_id", nullable = false, updatable = false)
    private String officerId;

    @Column(updatable = false)
    private String comment;

    @Column(name = "ai_review_id", updatable = false)
    private UUID aiReviewId;

    @Enumerated(EnumType.STRING)
    @Column(name = "ai_suggested_status", updatable = false)
    private SuggestedStatus aiSuggestedStatus;

    @Column(name = "decided_at", nullable = false, updatable = false)
    private Instant decidedAt;

    protected PropertyDecision() {
    }

    PropertyDecision(UUID propertyId, DecisionType decision, String officerId, String comment,
                     UUID aiReviewId, SuggestedStatus aiSuggestedStatus) {
        this.id = UUID.randomUUID();
        this.propertyId = propertyId;
        this.decision = decision;
        this.officerId = officerId;
        this.comment = comment;
        this.aiReviewId = aiReviewId;
        this.aiSuggestedStatus = aiSuggestedStatus;
        this.decidedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public UUID getPropertyId() { return propertyId; }
    public DecisionType getDecision() { return decision; }
    public String getOfficerId() { return officerId; }
    public String getComment() { return comment; }
    public UUID getAiReviewId() { return aiReviewId; }
    public SuggestedStatus getAiSuggestedStatus() { return aiSuggestedStatus; }
    public Instant getDecidedAt() { return decidedAt; }
}
