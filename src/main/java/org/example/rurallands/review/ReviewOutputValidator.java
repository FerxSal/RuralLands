package org.example.rurallands.review;

import com.networknt.schema.InputFormat;
import com.networknt.schema.Schema;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import java.util.List;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/** Validates raw model output against the JSON schema and maps it to {@link ReviewResult}. */
@Component
class ReviewOutputValidator {

    /** Either a parsed result or the validation problems (never includes the model text itself). */
    record Outcome(ReviewResult result, List<String> problems) {
        boolean valid() { return result != null; }
    }

    private final Schema schema = SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12)
            .getSchema(ReviewPrompt.read(ReviewPrompt.VERSION + ".schema.json"), InputFormat.JSON);
    private final JsonMapper mapper;

    ReviewOutputValidator(JsonMapper mapper) {
        this.mapper = mapper;
    }

    Outcome validate(String raw) {
        if (raw == null || raw.isBlank()) {
            return new Outcome(null, List.of("empty model output"));
        }
        String json = stripFences(raw.strip());
        List<com.networknt.schema.Error> errors;
        try {
            errors = schema.validate(json, InputFormat.JSON);
        } catch (RuntimeException e) { // not parseable as JSON at all
            return new Outcome(null, List.of("output is not valid JSON"));
        }
        if (!errors.isEmpty()) {
            return new Outcome(null, errors.stream().map(e -> e.getMessage()).limit(10).toList());
        }
        try {
            return new Outcome(mapper.readValue(json, ReviewResult.class), List.of());
        } catch (JacksonException e) {
            return new Outcome(null, List.of("unmappable model output"));
        }
    }

    /** Models sometimes wrap JSON in ```json fences despite instructions; accept that and nothing looser. */
    private static String stripFences(String s) {
        if (s.startsWith("```") && s.endsWith("```")) {
            int firstNewline = s.indexOf('\n');
            if (firstNewline > 0) {
                return s.substring(firstNewline + 1, s.length() - 3).strip();
            }
        }
        return s;
    }
}
