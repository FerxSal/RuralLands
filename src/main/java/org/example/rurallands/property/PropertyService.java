package org.example.rurallands.property;

import java.util.Optional;
import java.util.UUID;
import org.springframework.security.access.AccessDeniedException;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.PrecisionModel;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PropertyService {

    private static final int WGS84 = 4326;
    private static final GeometryFactory GEOMETRY = new GeometryFactory(new PrecisionModel(), WGS84);

    private final PropertyRepository repository;

    public PropertyService(PropertyRepository repository) {
        this.repository = repository;
    }

    /** Registers a property owned by the caller (their JWT subject). Only landowners register. */
    @Transactional
    public PropertyResponse create(CreatePropertyRequest request, Caller caller) {
        if (!caller.landowner()) {
            throw new AccessDeniedException("Only landowners can register properties.");
        }
        // JTS uses (x = longitude, y = latitude)
        var point = GEOMETRY.createPoint(new Coordinate(request.longitude(), request.latitude()));
        var property = new Property(caller.subject(), request.title().strip(), request.areaHectares(), point,
                request.cropType().strip(), request.description());
        return PropertyResponse.from(repository.save(property));
    }

    /** Updates area, location and crop type. Only the owning landowner may; anyone else gets the same 404 as a missing id. */
    @Transactional
    public PropertyResponse update(UUID id, UpdatePropertyRequest request, Caller caller) {
        if (!caller.landowner()) {
            throw new AccessDeniedException("Only landowners can edit properties.");
        }
        var property = repository.findByIdAndOwnerId(id, caller.subject())
                .orElseThrow(() -> new PropertyNotFoundException(id));
        property.update(request.areaHectares(), GEOMETRY.createPoint(new Coordinate(request.longitude(), request.latitude())),
                request.cropType().strip());
        return PropertyResponse.from(property);
    }

    @Transactional(readOnly = true)
    public PropertyResponse get(UUID id, Caller caller) {
        // Same 404 for "missing", "someone else's" and "legacy without owner": existence is not revealed.
        return visible(id, caller).map(PropertyResponse::from)
                .orElseThrow(() -> new PropertyNotFoundException(id));
    }

    @Transactional(readOnly = true)
    public Page<PropertyResponse> list(Pageable pageable, Caller caller) {
        var page = caller.officer()
                ? repository.findAll(pageable)
                : repository.findByOwnerId(requireLandowner(caller), pageable);
        return page.map(PropertyResponse::from);
    }

    private Optional<Property> visible(UUID id, Caller caller) {
        return caller.officer()
                ? repository.findById(id)
                : repository.findByIdAndOwnerId(id, requireLandowner(caller));
    }

    /** Officers see everything; otherwise the caller must be a landowner, and sees only their own subject's rows. */
    private static String requireLandowner(Caller caller) {
        if (!caller.landowner()) {
            throw new AccessDeniedException("No role allows reading properties.");
        }
        return caller.subject();
    }
}
