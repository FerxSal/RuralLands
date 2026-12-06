package org.example.rurallands.decision;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * An officer's decision. Who decided (JWT sub) and which property come from the token and the URL, never from here;
 * unknown JSON fields such as {@code officerId} or {@code ownerId} are ignored.
 */
public record DecisionRequest(
        @NotNull DecisionType decision,
        @Size(max = DecisionRequest.MAX_COMMENT) String comment) {

    static final int MAX_COMMENT = 2000;
    static final int MIN_REJECTION_COMMENT = 10;

    /** Rejection and correction requests need real evidence (10-2000 characters, ignoring surrounding whitespace); approval comments are optional. */
    @JsonIgnore
    @AssertTrue(message = "A rejection or correction request requires evidence of at least 10 characters")
    public boolean isRejectionCommentProvided() {
        return decision == DecisionType.APPROVED || normalizedComment() != null
                && normalizedComment().length() >= MIN_REJECTION_COMMENT;
    }

    /** Trimmed comment, or null when absent/blank. */
    String normalizedComment() {
        return comment == null || comment.isBlank() ? null : comment.strip();
    }
}
