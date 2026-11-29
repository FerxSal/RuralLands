package org.example.rurallands.review;

import java.net.URI;
import java.util.UUID;
import org.example.rurallands.property.Caller;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/properties/{propertyId}/reviews")
public class ReviewController {

    private final PropertyReviewService service;

    public ReviewController(PropertyReviewService service) {
        this.service = service;
    }

    /** Runs an AI review (or returns the one from the last minute). The result is a suggestion for the officer, never a decision. */
    @PostMapping
    public ResponseEntity<ReviewResponse> run(@PathVariable UUID propertyId, Authentication authentication) {
        var run = service.review(propertyId, Caller.from(authentication));
        var latest = URI.create("/api/properties/" + propertyId + "/reviews/latest");
        // 200 when a review younger than the cooldown is reused instead of calling the model again.
        return run.created()
                ? ResponseEntity.created(latest).body(run.review())
                : ResponseEntity.ok().location(latest).body(run.review());
    }

    @GetMapping("/latest")
    public ReviewResponse latest(@PathVariable UUID propertyId, Authentication authentication) {
        return service.latest(propertyId, Caller.from(authentication));
    }
}
