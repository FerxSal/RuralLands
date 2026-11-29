# PostGIS image plus pgvector (no official image ships both).
FROM postgis/postgis:17-3.6
RUN apt-get update \
    && apt-get install -y --no-install-recommends postgresql-17-pgvector \
    && apt-get clean
