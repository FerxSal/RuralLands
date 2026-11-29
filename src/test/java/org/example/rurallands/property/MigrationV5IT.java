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

/** V5 applied on top of a schema that already holds data (V4 state): existing rows must survive untouched. Skipped without Docker. */
@Testcontainers(disabledWithoutDocker = true)
class MigrationV5IT {

    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(
            DockerImageName.parse(new ImageFromDockerfile("rurallands-postgres-it", false)
                    .withDockerfile(Path.of("docker/postgres/Dockerfile")).get())
                    .asCompatibleSubstituteFor("postgres"));

    @Test
    void existingPropertiesKeepNullOwnerAndConstraintsApply() {
        var ds = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        var jdbc = new JdbcTemplate(ds);
        Flyway at = Flyway.configure().dataSource(ds).locations("classpath:db/migration").target("4").load();
        at.migrate();

        var legacyId = UUID.randomUUID();
        jdbc.update("""
                insert into property (id, title, area_hectares, location, crop_type, status, created_at, updated_at)
                values (?, 'Legacy', 5, ST_SetSRID(ST_MakePoint(-9.1, 38.7), 4326), 'Wheat', 'SUBMITTED', now(), now())""",
                legacyId);
        assertThat(jdbc.queryForObject("select count(*) from information_schema.columns "
                + "where table_name = 'property' and column_name = 'owner_id'", Integer.class)).isZero();

        // Pinned to V5: later migrations (V6+) are covered by their own tests.
        var result = Flyway.configure().dataSource(ds).locations("classpath:db/migration").target("5").load().migrate();

        assertThat(result.migrationsExecuted).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from property", Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select owner_id from property where id = ?", String.class, legacyId)).isNull();
        assertThat(jdbc.queryForObject("select title from property where id = ?", String.class, legacyId)).isEqualTo("Legacy");

        // Blank owners are rejected by the database; NULL (legacy) and real subjects are fine.
        assertThatThrownBy(() -> jdbc.update("update property set owner_id = '  ' where id = ?", legacyId))
                .hasMessageContaining("property_owner_id_not_blank");
        jdbc.update("update property set owner_id = 'sub-1' where id = ?", legacyId);
        assertThat(jdbc.queryForObject("select count(*) from pg_indexes where indexname = 'idx_property_owner_id'",
                Integer.class)).isEqualTo(1);
    }
}
