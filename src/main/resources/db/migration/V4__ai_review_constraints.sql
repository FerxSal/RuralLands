ALTER TABLE ai_review
    ADD CONSTRAINT ai_review_attempts_positive CHECK (attempts >= 1),
    ADD CONSTRAINT ai_review_warnings_is_array CHECK (jsonb_typeof(warnings_json) = 'array'),
    ADD CONSTRAINT ai_review_result_is_object CHECK (result_json IS NULL OR jsonb_typeof(result_json) = 'object');
