package org.example.rurallands.review;

import java.util.List;

/** Schema-validated model output (see prompts/property-review-v1.schema.json). */
public record ReviewResult(
        SuggestedStatus suggestedStatus,
        List<ExtractedField> extractedFields,
        MarketRateEstimate marketRateEstimate,
        List<String> flags,
        List<Source> sources,
        String uncertainty,
        List<String> warnings) {

    public record ExtractedField(String name, String value, double confidence) {
    }

    public record MarketRateEstimate(Double amountPerHectare, String currency, double confidence) {
    }

    public record Source(String title, String reference) {
    }
}
