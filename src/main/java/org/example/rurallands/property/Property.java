package org.example.rurallands.property;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import org.locationtech.jts.geom.Point;

@Entity
@Table(name = "property")
public class Property {

    @Id
    private UUID id;

    @Column(nullable = false)
    private String title;

    @Column(name = "area_hectares", nullable = false)
    private BigDecimal areaHectares;

    @Column(nullable = false, columnDefinition = "geometry(Point,4326)")
    private Point location;

    @Column(name = "crop_type", nullable = false)
    private String cropType;

    private String description;

    /** OIDC subject of the registering landowner; null only for legacy rows created before ownership existed. */
    @Column(name = "owner_id", updatable = false)
    private String ownerId;

    @Column(name = "photo_key")
    private String photoKey;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private PropertyStatus status;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Property() {
    }

    public Property(String ownerId, String title, BigDecimal areaHectares, Point location, String cropType,
                    String description) {
        if (ownerId == null || ownerId.isBlank()) {
            throw new IllegalArgumentException("ownerId is required");
        }
        this.ownerId = ownerId;
        this.id = UUID.randomUUID();
        this.title = title;
        this.areaHectares = areaHectares;
        this.location = location;
        this.cropType = cropType;
        this.description = description;
        this.status = PropertyStatus.SUBMITTED;
        this.createdAt = Instant.now();
        this.updatedAt = this.createdAt;
    }

    /**
     * The officer's status transition: a submitted property is approved, rejected or sent back for corrections.
     * Approval and rejection are terminal; a property awaiting corrections can still be decided.
     *
     * @throws PropertyAlreadyDecidedException if the property was already approved or rejected
     */
    public void decide(PropertyStatus outcome) {
        if (outcome == PropertyStatus.SUBMITTED) {
            throw new IllegalArgumentException("A decision must be APPROVED, REJECTED or CORRECTIONS_REQUESTED, not " + outcome);
        }
        if (status == PropertyStatus.APPROVED || status == PropertyStatus.REJECTED) {
            throw new PropertyAlreadyDecidedException(id);
        }
        this.status = outcome;
        this.updatedAt = Instant.now();
    }

    /**
     * The owner corrects the facts of a property that is still open (submitted, or sent back for corrections). The edit
     * puts it back to SUBMITTED so an officer reviews the new values.
     *
     * @throws PropertyNotEditableException if the property was already approved or rejected
     */
    public void update(BigDecimal areaHectares, Point location, String cropType) {
        if (status == PropertyStatus.APPROVED || status == PropertyStatus.REJECTED) {
            throw new PropertyNotEditableException(id);
        }
        this.areaHectares = areaHectares;
        this.location = location;
        this.cropType = cropType;
        this.status = PropertyStatus.SUBMITTED;
        this.updatedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public String getOwnerId() { return ownerId; }
    public String getTitle() { return title; }
    public BigDecimal getAreaHectares() { return areaHectares; }
    public Point getLocation() { return location; }
    public String getCropType() { return cropType; }
    public String getDescription() { return description; }
    public String getPhotoKey() { return photoKey; }
    public PropertyStatus getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
