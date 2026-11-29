package org.example.rurallands.property;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PropertyRepository extends JpaRepository<Property, UUID> {

    /** Owner-scoped page: filtering, counting, sorting and paging all happen in SQL. Legacy (null-owner) rows never match. */
    Page<Property> findByOwnerId(String ownerId, Pageable pageable);

    Optional<Property> findByIdAndOwnerId(UUID id, String ownerId);

    /** {@code SELECT … FOR UPDATE}: concurrent deciders queue on the row. Use inside a transaction only. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Property p where p.id = :id")
    Optional<Property> findByIdForUpdate(@Param("id") UUID id);
}
