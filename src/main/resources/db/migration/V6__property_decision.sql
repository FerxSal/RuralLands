-- Officer decisions: an append-only audit table. property.status keeps the current value; this table keeps who decided,
-- when and why. Decisions are terminal in v1, so UNIQUE (property_id) allows exactly one decision per property and is the
-- database backstop behind the application's row lock. Existing property and ai_review rows are not modified.
CREATE TABLE property_decision (
    id                  UUID PRIMARY KEY,
    property_id         UUID         NOT NULL UNIQUE REFERENCES property (id),
    decision            VARCHAR(20)  NOT NULL CHECK (decision IN ('APPROVED', 'REJECTED')),
    officer_id          VARCHAR(255) NOT NULL CHECK (length(btrim(officer_id)) > 0),   -- JWT sub of the deciding officer
    comment             TEXT CHECK (comment IS NULL OR length(comment) <= 2000),
    -- Snapshot of the latest AI review when the decision was made (informational); both NULL when none existed.
    ai_review_id        UUID REFERENCES ai_review (id),
    ai_suggested_status VARCHAR(20),
    decided_at          TIMESTAMPTZ  NOT NULL,
    CONSTRAINT property_decision_rejection_needs_comment
        CHECK (decision <> 'REJECTED' OR length(btrim(comment)) >= 10),
    CONSTRAINT property_decision_ai_snapshot_consistent
        CHECK ((ai_review_id IS NULL) = (ai_suggested_status IS NULL))
);

-- Append-only: ordinary UPDATE/DELETE is refused by the database itself (TRUNCATE is not covered; it is not an application path).
CREATE FUNCTION property_decision_append_only() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'property_decision is append-only (% refused)', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER property_decision_append_only
    BEFORE UPDATE OR DELETE ON property_decision
    FOR EACH ROW EXECUTE FUNCTION property_decision_append_only();

-- Property status was an unconstrained VARCHAR. This fails the migration (and rolls it back, DDL is transactional in
-- PostgreSQL) if any existing row holds another value; none can, as only these three values exist in the code.
ALTER TABLE property ADD CONSTRAINT property_status_valid CHECK (status IN ('SUBMITTED', 'APPROVED', 'REJECTED'));
