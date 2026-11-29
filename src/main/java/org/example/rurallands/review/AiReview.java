package org.example.rurallands.review;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "ai_review")
public class AiReview {

    @Id
    private UUID id;

    @Column(name = "property_id", nullable = false)
    private UUID propertyId;

    @Column(name = "model_name", nullable = false)
    private String modelName;

    @Column(name = "prompt_version", nullable = false)
    private String promptVersion;

    @Enumerated(EnumType.STRING)
    @Column(name = "suggested_status", nullable = false)
    private SuggestedStatus suggestedStatus;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "result_json")
    private String resultJson;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "warnings_json", nullable = false)
    private String warningsJson;

    @Column(nullable = false)
    private int attempts;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected AiReview() {
    }

    AiReview(UUID propertyId, String modelName, String promptVersion, SuggestedStatus suggestedStatus,
             String resultJson, String warningsJson, int attempts) {
        this.id = UUID.randomUUID();
        this.propertyId = propertyId;
        this.modelName = modelName;
        this.promptVersion = promptVersion;
        this.suggestedStatus = suggestedStatus;
        this.resultJson = resultJson;
        this.warningsJson = warningsJson;
        this.attempts = attempts;
        this.createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public UUID getPropertyId() { return propertyId; }
    public String getModelName() { return modelName; }
    public String getPromptVersion() { return promptVersion; }
    public SuggestedStatus getSuggestedStatus() { return suggestedStatus; }
    public String getResultJson() { return resultJson; }
    public String getWarningsJson() { return warningsJson; }
    public int getAttempts() { return attempts; }
    public Instant getCreatedAt() { return createdAt; }
}
