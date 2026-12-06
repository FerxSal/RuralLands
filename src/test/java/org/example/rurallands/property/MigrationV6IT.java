package org.example.rurallands.property;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Path;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.images.builder.ImageFromDockerfile;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** V6 applied on a V5 schema that already holds data. Throwaway Testcontainers database only. Skipped without Docker. */
@Testcontainers(disabledWithoutDocker = true)
class MigrationV6IT {

    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(
            DockerImageName.parse(new ImageFromDockerfile("rurallands-postgres-it", false)
                    .withDockerfile(Path.of("docker/postgres/Dockerfile")).get())
                    .asCompatibleSubstituteFor("postgres"));

    private static UUID insertProperty(JdbcTemplate jdbc, String title, String status, String owner) {
        var id = UUID.randomUUID();
        jdbc.update("""
                insert into property (id, title, area_hectares, location, crop_type, status, created_at, updated_at, owner_id)
                values (?, ?, 5, ST_SetSRID(ST_MakePoint(-9.1, 38.7), 4326), 'Wheat', ?, now(), now(), ?)""",
                id, title, status, owner);
        return id;
    }

    @Test
    void preservesExistingDataEnforcesConstraintsAndRefusesInvalidStatuses() {
        var ds = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        var jdbc = new JdbcTemplate(ds);
        Flyway.configure().dataSource(ds).locations("classpath:db/migration").target("5").load().migrate();

        var submitted = insertProperty(jdbc, "Submitted", "SUBMITTED", "owner-1");
        var legacy = insertProperty(jdbc, "Legacy", "APPROVED", null);
        var bogus = insertProperty(jdbc, "Bogus", "WEIRD", "owner-2");
        var reviewId = UUID.randomUUID();
        jdbc.update("""
                insert into ai_review (id, property_id, model_name, prompt_version, suggested_status, warnings_json, attempts, created_at)
                values (?, ?, 'm', 'v1', 'READY', '[]'::jsonb, 1, now())""", reviewId, submitted);

        // An unexpected status value makes V6 fail, and nothing is left half-applied.
        var v6 = Flyway.configure().dataSource(ds).locations("classpath:db/migration").target("6").load();
        assertThatThrownBy(v6::migrate).isInstanceOf(RuntimeException.class);
        assertThat(jdbc.queryForObject("select to_regclass('property_decision') is null", Boolean.class)).isTrue();

        jdbc.update("update property set status = 'REJECTED' where id = ?", bogus);
        assertThat(v6.migrate().migrationsExecuted).isEqualTo(1);

        // Existing data is untouched.
        assertThat(jdbc.queryForObject("select count(*) from property", Integer.class)).isEqualTo(3);
        assertThat(jdbc.queryForObject("select status from property where id = ?", String.class, legacy)).isEqualTo("APPROVED");
        assertThat(jdbc.queryForObject("select owner_id from property where id = ?", String.class, legacy)).isNull();
        assertThat(jdbc.queryForObject("select owner_id from property where id = ?", String.class, submitted)).isEqualTo("owner-1");
        assertThat(jdbc.queryForObject("select count(*) from ai_review", Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from property_decision", Integer.class)).isZero();

        // Status values are now constrained.
        assertThatThrownBy(() -> jdbc.update("update property set status = 'WEIRD' where id = ?", submitted))
                .hasMessageContaining("property_status_valid");

        // Decision table rules.
        jdbc.update("""
                insert into property_decision (id, property_id, decision, officer_id, comment, ai_review_id, ai_suggested_status, decided_at)
                values (?, ?, 'REJECTED', 'officer-1', 'Boundaries unclear in the photo', ?, 'READY', now())""",
                UUID.randomUUID(), submitted, reviewId);
        assertThatThrownBy(() -> jdbc.update("""
                insert into property_decision (id, property_id, decision, officer_id, decided_at)
                values (?, ?, 'APPROVED', 'officer-2', now())""", UUID.randomUUID(), submitted))
                .hasMessageContaining("property_decision_property_id_key"); // one decision per property
        assertThatThrownBy(() -> jdbc.update("""
                insert into property_decision (id, property_id, decision, officer_id, comment, decided_at)
                values (?, ?, 'REJECTED', 'officer-1', 'too short', now())""", UUID.randomUUID(), legacy))
                .hasMessageContaining("property_decision_rejection_needs_comment");
        assertThatThrownBy(() -> jdbc.update("""
                insert into property_decision (id, property_id, decision, officer_id, ai_review_id, decided_at)
                values (?, ?, 'APPROVED', 'officer-1', ?, now())""", UUID.randomUUID(), legacy, reviewId))
                .hasMessageContaining("property_decision_ai_snapshot_consistent");
        assertThatThrownBy(() -> jdbc.update("""
                insert into property_decision (id, property_id, decision, officer_id, decided_at)
                values (?, ?, 'APPROVED', '  ', now())""", UUID.randomUUID(), legacy))
                .hasMessageContaining("officer_id");
        assertThatThrownBy(() -> jdbc.update("""
                insert into property_decision (id, property_id, decision, officer_id, decided_at)
                values (?, ?, 'MAYBE', 'officer-1', now())""", UUID.randomUUID(), legacy))
                .hasMessageContaining("decision");

        // Append-only at the database level.
        assertThatThrownBy(() -> jdbc.update("update property_decision set comment = 'edited'"))
                .hasMessageContaining("append-only");
        assertThatThrownBy(() -> jdbc.update("delete from property_decision"))
                .hasMessageContaining("append-only");
        assertThat(jdbc.queryForObject("select count(*) from property_decision", Integer.class)).isEqualTo(1);
    }
}
