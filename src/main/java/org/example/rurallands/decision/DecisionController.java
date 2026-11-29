package org.example.rurallands.decision;

import jakarta.validation.Valid;
import java.net.URI;
import java.util.List;
import java.util.UUID;
import org.example.rurallands.property.Caller;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Officer decisions on properties. Officer-only (URL rule in SecurityConfig and again in the service). */
@RestController
@RequestMapping("/api/properties/{propertyId}/decisions")
public class DecisionController {

    private final DecisionService service;

    public DecisionController(DecisionService service) {
        this.service = service;
    }

    @PostMapping
    public ResponseEntity<DecisionResponse> decide(@PathVariable UUID propertyId,
                                                   @Valid @RequestBody DecisionRequest request,
                                                   Authentication authentication) {
        var created = service.decide(propertyId, request, Caller.from(authentication));
        return ResponseEntity.created(URI.create("/api/properties/" + propertyId + "/decisions")).body(created);
    }

    @GetMapping
    public List<DecisionResponse> history(@PathVariable UUID propertyId, Authentication authentication) {
        return service.history(propertyId, Caller.from(authentication));
    }
}
