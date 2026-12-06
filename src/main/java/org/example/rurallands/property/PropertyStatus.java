package org.example.rurallands.property;

/** Human-decided registration status. AI suggestions are stored separately and never set this. */
public enum PropertyStatus {
    SUBMITTED,
    APPROVED,
    REJECTED,
    /** An officer asked the owner for changes; the property can still be approved or rejected afterwards. */
    CORRECTIONS_REQUESTED
}
