package org.example.rurallands.decision;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;

class DecisionRequestTest {

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    private boolean valid(DecisionType decision, String comment) {
        return validator.validate(new DecisionRequest(decision, comment)).isEmpty();
    }

    @Test
    void correctionRequestNeedsEvidenceLikeRejection() {
        assertThat(valid(DecisionType.CORRECTIONS_REQUESTED, null)).isFalse();
        assertThat(valid(DecisionType.CORRECTIONS_REQUESTED, "123456789")).isFalse();
        assertThat(valid(DecisionType.CORRECTIONS_REQUESTED, "Please upload a clearer boundary photo")).isTrue();
    }

    @Test
    void decisionIsRequired() {
        assertThat(valid(null, "whatever comment")).isFalse();
    }

    @Test
    void approvalCommentIsOptionalAndCappedAt2000() {
        assertThat(valid(DecisionType.APPROVED, null)).isTrue();
        assertThat(valid(DecisionType.APPROVED, "")).isTrue();
        assertThat(valid(DecisionType.APPROVED, "  ")).isTrue();
        assertThat(valid(DecisionType.APPROVED, "x".repeat(2000))).isTrue();
        assertThat(valid(DecisionType.APPROVED, "x".repeat(2001))).isFalse();
    }

    @Test
    void rejectionNeedsTenToTwoThousandCharacters() {
        assertThat(valid(DecisionType.REJECTED, null)).isFalse();
        assertThat(valid(DecisionType.REJECTED, "")).isFalse();
        assertThat(valid(DecisionType.REJECTED, " ".repeat(30))).isFalse();
        assertThat(valid(DecisionType.REJECTED, "123456789")).isFalse();
        assertThat(valid(DecisionType.REJECTED, "  123456789  ")).isFalse(); // whitespace does not count
        assertThat(valid(DecisionType.REJECTED, "1234567890")).isTrue();
        assertThat(valid(DecisionType.REJECTED, "x".repeat(2000))).isTrue();
        assertThat(valid(DecisionType.REJECTED, "x".repeat(2001))).isFalse();
    }
}
