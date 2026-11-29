-- Ownership: the OIDC subject (JWT "sub") of the landowner who registered the property.
-- Nullable on purpose: properties that predate ownership stay NULL ("legacy"); they are visible to officers
-- only and are never assigned an owner automatically. No default and no backfill, so existing rows are untouched.
-- ADD COLUMN without a default is a catalog-only change in PostgreSQL (no table rewrite).
ALTER TABLE property ADD COLUMN owner_id VARCHAR(255);

-- A blank owner would silently behave as "someone's property"; reject it at the database as well.
ALTER TABLE property ADD CONSTRAINT property_owner_id_not_blank
    CHECK (owner_id IS NULL OR length(btrim(owner_id)) > 0);

-- Owner-scoped listing/lookup: WHERE owner_id = ?
CREATE INDEX idx_property_owner_id ON property (owner_id);
