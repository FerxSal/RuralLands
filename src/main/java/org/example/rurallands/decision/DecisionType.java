package org.example.rurallands.decision;

import org.example.rurallands.property.PropertyStatus;

/** What an officer can decide. Maps one-to-one onto the terminal property statuses. */
public enum DecisionType {
    APPROVED(PropertyStatus.APPROVED),
    REJECTED(PropertyStatus.REJECTED);

    private final PropertyStatus resultingStatus;

    DecisionType(PropertyStatus resultingStatus) {
        this.resultingStatus = resultingStatus;
    }

    public PropertyStatus resultingStatus() {
        return resultingStatus;
    }
}
