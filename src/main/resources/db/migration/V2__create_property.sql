CREATE TABLE property (
    id            UUID PRIMARY KEY,
    title         VARCHAR(200)   NOT NULL,
    area_hectares NUMERIC(12, 2) NOT NULL CHECK (area_hectares > 0),
    location      geometry(Point, 4326) NOT NULL,
    crop_type     VARCHAR(100)   NOT NULL,
    description   TEXT,
    photo_key     VARCHAR(500),
    status        VARCHAR(20)    NOT NULL,
    created_at    TIMESTAMPTZ    NOT NULL,
    updated_at    TIMESTAMPTZ    NOT NULL
);

CREATE INDEX idx_property_location ON property USING GIST (location);
CREATE INDEX idx_property_status ON property (status);
