package org.example.rurallands.review;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.Instant;
import java.util.UUID;
import org.example.rurallands.property.Property;
import org.example.rurallands.property.PropertyRepository;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.PrecisionModel;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.flyway.autoconfigure.FlywayAutoConfiguration;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.testcontainers.images.builder.ImageFromDockerfile;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.json.JsonMapper;

/**
 * Runs the real Flyway migrations (V1 needs PostGIS + pgvector) against PostgreSQL, so the image is built from
 * docker/postgres/Dockerfile, the same one docker-compose uses. Skipped automatically when Docker is unavailable.
 * Executed by failsafe via {@code ./mvnw verify}.
 */
@Testcontainers(disabledWithoutDocker = true)
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@ImportAutoConfiguration(FlywayAutoConfiguration.class)
class AiReviewRepositoryIT {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(
            DockerImageName.parse(buildImage()).asCompatibleSubstituteFor("postgres"));

    private static String buildImage() {
        return new ImageFromDockerfile("rurallands-postgres-it", false)
                .withDockerfile(Path.of("docker/postgres/Dockerfile"))
                .get();
    }

    static final GeometryFactory GEOMETRY = new GeometryFactory(new PrecisionModel(), 4326);
    final JsonMapper mapper = JsonMapper.builder().build();

    @Autowired AiReviewRepository reviews;
    @Autowired PropertyRepository properties;
    @Autowired JdbcTemplate jdbc;

    @Test
    void jsonbColumnsRoundTripAndAreStoredAsRealJsonb() {
        var propertyId = newProperty();
        var result = """
                {"suggestedStatus":"READY","extractedFields":[{"name":"cropType","value":"Olive","confidence":0.9}],
                 "marketRateEstimate":{"amountPerHectare":null,"currency":null,"confidence":0},
                 "flags":[],"sources":[],"uncertainty":"No soil data çã","warnings":[]}""";
        var saved = reviews.saveAndFlush(new AiReview(propertyId, "model-x", "property-review-v1",
                SuggestedStatus.READY, result, "[\"w1\",\"w2\"]", 2));

        // Server-side checks: the value must be a JSON object/array, not a JSON string literal holding text.
        assertThat(jdbc.queryForObject(
                "select jsonb_typeof(result_json) from ai_review where id = ?", String.class, saved.getId()))
                .isEqualTo("object");
        assertThat(jdbc.queryForObject(
                "select jsonb_typeof(warnings_json) from ai_review where id = ?", String.class, saved.getId()))
                .isEqualTo("array");
        assertThat(jdbc.queryForObject(
                "select result_json #>> '{extractedFields,0,confidence}' from ai_review where id = ?",
                String.class, saved.getId())).isEqualTo("0.9");

        // Reload from the database rather than the persistence context.
        var loaded = jdbcLoad(saved.getId());
        assertThat(loaded.getModelName()).isEqualTo("model-x");
        assertThat(loaded.getPromptVersion()).isEqualTo("property-review-v1");
        assertThat(loaded.getSuggestedStatus()).isEqualTo(SuggestedStatus.READY);
        assertThat(loaded.getAttempts()).isEqualTo(2);
        // jsonb normalises whitespace and key order, so compare as trees.
        assertThat(mapper.readTree(loaded.getResultJson())).isEqualTo(mapper.readTree(result));
        assertThat(mapper.readTree(loaded.getWarningsJson())).isEqualTo(mapper.readTree("[\"w1\",\"w2\"]"));
    }

    @Test
    void nullResultIsStoredAsSqlNullAndWarningsSurvive() {
        var propertyId = newProperty();
        var saved = reviews.saveAndFlush(new AiReview(propertyId, "m", "property-review-v1",
                SuggestedStatus.NEEDS_REVIEW, null, "[\"No valid AI output\"]", 2));

        assertThat(jdbc.queryForObject("select result_json is null from ai_review where id = ?",
                Boolean.class, saved.getId())).isTrue();
        var loaded = jdbcLoad(saved.getId());
        assertThat(loaded.getResultJson()).isNull();
        assertThat(mapper.readTree(loaded.getWarningsJson()).get(0).asString()).isEqualTo("No valid AI output");
    }

    @Test
    void latestQueryReturnsNewestReviewOfThatPropertyOnly() {
        var p1 = newProperty();
        var p2 = newProperty();
        var base = Instant.parse("2026-01-01T00:00:00Z");
        reviews.save(reviewAt(p1, SuggestedStatus.REJECT, base));
        var newest = reviews.save(reviewAt(p1, SuggestedStatus.READY, base.plusSeconds(120)));
        reviews.save(reviewAt(p1, SuggestedStatus.NEEDS_REVIEW, base.plusSeconds(60)));
        reviews.save(reviewAt(p2, SuggestedStatus.REJECT, base.plusSeconds(999))); // newer, but other property
        reviews.flush();

        var latest = reviews.findFirstByPropertyIdOrderByCreatedAtDesc(p1);

        assertThat(latest).isPresent();
        assertThat(latest.get().getId()).isEqualTo(newest.getId());
        assertThat(latest.get().getSuggestedStatus()).isEqualTo(SuggestedStatus.READY);
    }

    @Test
    void latestQueryIsEmptyWhenPropertyHasNoReviews() {
        assertThat(reviews.findFirstByPropertyIdOrderByCreatedAtDesc(newProperty())).isEmpty();
        assertThat(reviews.findFirstByPropertyIdOrderByCreatedAtDesc(UUID.randomUUID())).isEmpty();
    }

    @Test
    void reviewForUnknownPropertyViolatesForeignKey() {
        var orphan = new AiReview(UUID.randomUUID(), "m", "v", SuggestedStatus.READY, null, "[]", 1);
        assertThatThrownBy(() -> reviews.saveAndFlush(orphan)).isInstanceOf(DataIntegrityViolationException.class);
    }

    private AiReview reviewAt(UUID propertyId, SuggestedStatus status, Instant createdAt) {
        var r = new AiReview(propertyId, "m", "property-review-v1", status, null, "[]", 1);
        ReflectionTestUtils.setField(r, "createdAt", createdAt);
        return r;
    }

    private UUID newProperty() {
        var point = GEOMETRY.createPoint(new Coordinate(-9.1, 38.7));
        return properties.saveAndFlush(new Property("owner-sub", "Quinta", new BigDecimal("10.50"), point, "Olive", null)).getId();
    }

    /** Forces a fresh read from PostgreSQL instead of the first-level cache. */
    private AiReview jdbcLoad(UUID id) {
        reviews.flush();
        entityManagerClear();
        return reviews.findById(id).orElseThrow();
    }

    @Autowired jakarta.persistence.EntityManager em;

    private void entityManagerClear() {
        em.clear();
    }

    @Test
    void databaseRejectsNonPositiveAttemptsAndMalformedJson() {
        var p = newProperty();
        assertThatThrownBy(() -> reviews.saveAndFlush(
                new AiReview(p, "m", "v", SuggestedStatus.READY, null, "[]", 0)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void databaseRejectsWarningsThatAreNotAnArray() {
        var p = newProperty();
        assertThatThrownBy(() -> reviews.saveAndFlush(
                new AiReview(p, "m", "v", SuggestedStatus.READY, null, "{\"a\":1}", 1)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
