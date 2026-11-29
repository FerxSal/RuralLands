package org.example.rurallands.review;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AiReviewRepository extends JpaRepository<AiReview, UUID> {

    Optional<AiReview> findFirstByPropertyIdOrderByCreatedAtDesc(UUID propertyId);
}
