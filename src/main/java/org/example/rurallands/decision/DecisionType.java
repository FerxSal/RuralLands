package org.example.rurallands.decision;

import org.example.rurallands.property.PropertyStatus;

/** What an officer can decide. Maps one-to-one onto property statuses; only approval and rejection are terminal. */
public enum DecisionType {
    APPROVED(PropertyStatus.APPROVED),
    REJECTED(PropertyStatus.REJECTED),
    CORRECTIONS_REQUESTED(PropertyStatus.CORRECTIONS_REQUESTED);

    private final PropertyStatus resultingStatus;

    DecisionType(PropertyStatus resultingStatus) {
        this.resultingStatus = resultingStatus;
    }

    public PropertyStatus resultingStatus() {
        return resultingStatus;
    }
}
