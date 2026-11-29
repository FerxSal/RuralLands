package org.example.rurallands.decision;

import java.util.List;
import java.util.UUID;
import org.springframework.data.repository.Repository;

/**
 * Deliberately not a JpaRepository: the audit trail can be appended to and read, and nothing else
 * (no delete, no deleteAll, no update paths).
 */
public interface PropertyDecisionRepository extends Repository<PropertyDecision, UUID> {

    /** Inserts and flushes, so a unique-constraint violation surfaces here and not at commit. */
    PropertyDecision saveAndFlush(PropertyDecision decision);

    List<PropertyDecision> findByPropertyIdOrderByDecidedAtDesc(UUID propertyId);
}
