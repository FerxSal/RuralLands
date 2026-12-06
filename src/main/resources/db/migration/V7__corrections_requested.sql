-- "Request corrections" is a decision that does not close the property: the officer can decide again later, so a property
-- may have several decision rows (the append-only trigger still protects each one). Evidence (comment, >= 10 chars) is
-- required for everything except approval.
-- CORRECTIONS_REQUESTED is 21 characters; the columns were VARCHAR(20).
ALTER TABLE property ALTER COLUMN status TYPE VARCHAR(30);
ALTER TABLE property_decision ALTER COLUMN decision TYPE VARCHAR(30);

ALTER TABLE property_decision DROP CONSTRAINT property_decision_property_id_key;
CREATE INDEX idx_property_decision_property ON property_decision (property_id, decided_at DESC);

ALTER TABLE property_decision DROP CONSTRAINT property_decision_decision_check;
ALTER TABLE property_decision ADD CONSTRAINT property_decision_decision_check
    CHECK (decision IN ('APPROVED', 'REJECTED', 'CORRECTIONS_REQUESTED'));

ALTER TABLE property_decision DROP CONSTRAINT property_decision_rejection_needs_comment;
ALTER TABLE property_decision ADD CONSTRAINT property_decision_evidence_needs_comment
    CHECK (decision = 'APPROVED' OR length(btrim(comment)) >= 10);

ALTER TABLE property DROP CONSTRAINT property_status_valid;
ALTER TABLE property ADD CONSTRAINT property_status_valid
    CHECK (status IN ('SUBMITTED', 'APPROVED', 'REJECTED', 'CORRECTIONS_REQUESTED'));
