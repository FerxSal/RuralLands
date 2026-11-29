CREATE TABLE ai_review (
    id               UUID PRIMARY KEY,
    property_id      UUID        NOT NULL REFERENCES property (id),
    model_name       VARCHAR(200) NOT NULL,
    prompt_version   VARCHAR(100) NOT NULL,
    suggested_status VARCHAR(20) NOT NULL,
    result_json      JSONB,                -- validated model output; NULL when no valid output was obtained
    warnings_json    JSONB       NOT NULL, -- array of strings (model + system warnings)
    attempts         INT         NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_ai_review_property_created ON ai_review (property_id, created_at DESC);
