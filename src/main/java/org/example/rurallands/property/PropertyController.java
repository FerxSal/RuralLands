package org.example.rurallands.property;

import jakarta.validation.Valid;
import java.net.URI;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/properties")
public class PropertyController {

    private final PropertyService service;

    public PropertyController(PropertyService service) {
        this.service = service;
    }

    @PostMapping
    public ResponseEntity<PropertyResponse> create(@Valid @RequestBody CreatePropertyRequest request,
                                                   Authentication authentication) {
        var created = service.create(request, Caller.from(authentication));
        return ResponseEntity.created(URI.create("/api/properties/" + created.id())).body(created);
    }

    @GetMapping("/{id}")
    public PropertyResponse get(@PathVariable UUID id, Authentication authentication) {
        return service.get(id, Caller.from(authentication));
    }

    @PutMapping("/{id}")
    public PropertyResponse update(@PathVariable UUID id, @Valid @RequestBody UpdatePropertyRequest request,
                                   Authentication authentication) {
        return service.update(id, request, Caller.from(authentication));
    }

    @GetMapping
    public Page<PropertyResponse> list(Pageable pageable, Authentication authentication) {
        return service.list(pageable, Caller.from(authentication));
    }
}
