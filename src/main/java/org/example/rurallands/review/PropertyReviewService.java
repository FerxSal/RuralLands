package org.example.rurallands.review;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.example.rurallands.property.Caller;
import org.springframework.security.access.AccessDeniedException;
import org.example.rurallands.property.PropertyResponse;
import org.example.rurallands.property.PropertyService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

@Service
public class PropertyReviewService {

    private static final Logger log = LoggerFactory.getLogger(PropertyReviewService.class);
    /** First try plus one retry (CLAUDE.md: on invalid output retry once, then NEEDS_REVIEW). */
    static final int MAX_ATTEMPTS = 2;
    private static final double TOLERANCE = 1e-3;

    private final PropertyService properties;
    private final AiReviewRepository reviews;
    private final AiModelClient model;
    private final ReviewPrompt prompt;
    private final ReviewOutputValidator validator;
    private final JsonMapper mapper;
    private final Duration cooldown;

    PropertyReviewService(PropertyService properties, AiReviewRepository reviews, AiModelClient model,
                          ReviewPrompt prompt, ReviewOutputValidator validator, JsonMapper mapper,
                          @Value("${rurallands.ai.review-cooldown:PT60S}") Duration cooldown) {
        this.properties = properties;
        this.reviews = reviews;
        this.model = model;
        this.prompt = prompt;
        this.validator = validator;
        this.mapper = mapper;
        this.cooldown = cooldown;
    }

    /**
     * Not transactional on purpose: the (slow) model call must not hold a DB connection.
     * A review younger than the cooldown is returned instead of calling the model again (cost control).
     */
    public ReviewRun review(UUID propertyId, Caller caller) {
        requireOfficer(caller);
        var property = properties.get(propertyId, caller); // throws PropertyNotFoundException

        if (cooldown.isPositive()) {
            var recent = reviews.findFirstByPropertyIdOrderByCreatedAtDesc(propertyId)
                    .filter(r -> r.getCreatedAt().isAfter(Instant.now().minus(cooldown)));
            if (recent.isPresent()) {
                log.info("Reusing recent AI review property={} review={}", propertyId, recent.get().getId());
                return new ReviewRun(toResponse(recent.get()), false);
            }
        }

        var system = prompt.system();
        var baseUser = prompt.user(property);

        var warnings = new ArrayList<String>();
        ReviewResult result = null;
        int attempts = 0;
        String user = baseUser;
        while (result == null && attempts < MAX_ATTEMPTS) {
            attempts++;
            try {
                var outcome = validator.validate(model.complete(system, user));
                if (outcome.valid()) {
                    result = outcome.result();
                } else {
                    log.warn("AI output invalid property={} attempt={} problems={}",
                            propertyId, attempts, outcome.problems().size());
                    var problems = String.join("; ", outcome.problems());
                    warnings.add("Attempt " + attempts + " returned invalid output: " + problems);
                    // Retry with feedback instead of repeating the identical request.
                    user = baseUser + "\n\nYour previous answer was rejected: " + problems
                            + ".\nReturn only the corrected JSON object.";
                }
            } catch (ModelUnavailableException e) {
                log.warn("AI model unavailable property={} attempt={}", propertyId, attempts);
                warnings.add("Attempt " + attempts + " failed: " + e.getMessage());
            }
        }

        SuggestedStatus status;
        String resultJson = null;
        if (result == null) {
            status = SuggestedStatus.NEEDS_REVIEW;
            warnings.add("No valid AI output; manual review required.");
        } else {
            result = enforceGuardrails(result, property, warnings);
            status = result.suggestedStatus();
            warnings.addAll(0, result.warnings());
            resultJson = mapper.writeValueAsString(result);
        }

        var saved = reviews.save(new AiReview(propertyId, model.modelName(), ReviewPrompt.VERSION, status,
                resultJson, mapper.writeValueAsString(warnings), attempts));
        log.info("AI review stored property={} review={} status={} attempts={}",
                propertyId, saved.getId(), status, attempts);
        return new ReviewRun(toResponse(saved), true);
    }

    public ReviewResponse latest(UUID propertyId, Caller caller) {
        requireOfficer(caller);
        properties.get(propertyId, caller);
        return reviews.findFirstByPropertyIdOrderByCreatedAtDesc(propertyId)
                .map(this::toResponse)
                .orElseThrow(() -> new ReviewNotFoundException(propertyId));
    }

    /** Defence in depth behind the URL rule: AI reviews are for officers only. */
    private static void requireOfficer(Caller caller) {
        if (!caller.officer()) {
            throw new AccessDeniedException("AI reviews are available to registry officers only.");
        }
    }

    /**
     * The model's READY never outruns unsourced prices, missing fields, or values that contradict the submission.
     */
    private ReviewResult enforceGuardrails(ReviewResult r, PropertyResponse p, List<String> warnings) {
        var status = r.suggestedStatus();
        var estimate = r.marketRateEstimate();
        boolean downgrade = false;

        if (estimate.amountPerHectare() != null && r.sources().isEmpty()) {
            warnings.add("Market-rate estimate has no cited source; discarded.");
            estimate = new ReviewResult.MarketRateEstimate(null, null, 0);
            downgrade = true;
        }
        if (r.extractedFields().stream().anyMatch(f -> f.value() == null)) {
            warnings.add("Some fields are missing; READY downgraded to NEEDS_REVIEW.");
            downgrade = true;
        }
        for (var f : r.extractedFields()) {
            if (f.value() != null && contradicts(f, p)) {
                warnings.add("Extracted " + f.name() + " differs from the submitted value; check manually.");
                downgrade = true;
            }
        }
        if (downgrade && status == SuggestedStatus.READY) {
            status = SuggestedStatus.NEEDS_REVIEW;
        }
        return new ReviewResult(status, r.extractedFields(), estimate, r.flags(), r.sources(),
                r.uncertainty(), r.warnings());
    }

    /** True when the model "extracted" a value that disagrees with what the owner submitted. */
    private static boolean contradicts(ReviewResult.ExtractedField f, PropertyResponse p) {
        String v = f.value().strip();
        return switch (f.name()) {
            case "title" -> !v.equalsIgnoreCase(p.title().strip());
            case "cropType" -> !v.equalsIgnoreCase(p.cropType().strip());
            case "areaHectares" -> differs(v, p.areaHectares().doubleValue());
            case "latitude" -> differs(v, p.latitude());
            case "longitude" -> differs(v, p.longitude());
            default -> false; // e.g. description: free text, not comparable
        };
    }

    private static boolean differs(String value, double expected) {
        try {
            return Math.abs(Double.parseDouble(value) - expected) > TOLERANCE;
        } catch (NumberFormatException e) {
            return true;
        }
    }

    private ReviewResponse toResponse(AiReview e) {
        try {
            ReviewResult result = e.getResultJson() == null ? null
                    : mapper.readValue(e.getResultJson(), ReviewResult.class);
            List<String> warnings = mapper.readValue(e.getWarningsJson(), new TypeReference<List<String>>() { });
            return new ReviewResponse(e.getId(), e.getPropertyId(), e.getModelName(), e.getPromptVersion(),
                    e.getSuggestedStatus(), result, warnings, e.getAttempts(), e.getCreatedAt());
        } catch (JacksonException ex) {
            throw new IllegalStateException("Stored AI review " + e.getId() + " is unreadable", ex);
        }
    }
}
