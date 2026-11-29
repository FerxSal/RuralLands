package org.example.rurallands.property;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.testcontainers.images.builder.ImageFromDockerfile;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** Ownership end to end: HTTP -> security -> service -> SQL on a real (Testcontainers) PostgreSQL. Skipped without Docker. */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest
@AutoConfigureMockMvc
class PropertyOwnershipIT {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(
            DockerImageName.parse(new ImageFromDockerfile("rurallands-postgres-it", false)
                    .withDockerfile(Path.of("docker/postgres/Dockerfile")).get())
                    .asCompatibleSubstituteFor("postgres"));

    static RequestPostProcessor landowner(String sub) {
        return jwt().jwt(j -> j.subject(sub)).authorities(new SimpleGrantedAuthority("ROLE_LANDOWNER"));
    }

    static final RequestPostProcessor ALICE = landowner("alice-sub");
    static final RequestPostProcessor BOB = landowner("bob-sub");
    static final RequestPostProcessor OFFICER = jwt().jwt(j -> j.subject("officer-sub"))
            .authorities(new SimpleGrantedAuthority("ROLE_OFFICER"));

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void cleanDatabase() {
        // Testcontainers database only, never the development database.
        jdbc.update("delete from ai_review");
        jdbc.update("delete from property");
    }

    private String create(RequestPostProcessor who, String title, String extraJson) throws Exception {
        var body = mvc.perform(post("/api/properties").with(who).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"%s","areaHectares":10,"latitude":38.7,"longitude":-9.1,"cropType":"Olive"%s}"""
                                .formatted(title, extraJson)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.id");
    }

    /** Titles on a page as Alice sees it. */
    private List<String> titles(String url) throws Exception {
        var body = mvc.perform(get(url).with(ALICE)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.content[*].title");
    }

    private UUID insertLegacy(String title) {
        var id = UUID.randomUUID();
        jdbc.update("""
                insert into property (id, title, area_hectares, location, crop_type, status, created_at, updated_at)
                values (?, ?, 5, ST_SetSRID(ST_MakePoint(-9.1, 38.7), 4326), 'Wheat', 'SUBMITTED', now(), now())""",
                id, title);
        return id;
    }

    private String ownerInDb(String id) {
        return jdbc.queryForObject("select owner_id from property where id = ?::uuid", String.class, id);
    }

    @Test
    void landownerCreatesPropertyOwnedByTheirJwtSubject() throws Exception {
        var id = create(ALICE, "Alice farm", "");

        assertThat(ownerInDb(id)).isEqualTo("alice-sub");
    }

    @Test
    void submittedOwnerIdIsNeverTrusted() throws Exception {
        var id = create(ALICE, "Alice farm", ",\"ownerId\":\"bob-sub\",\"owner_id\":\"bob-sub\"");

        assertThat(ownerInDb(id)).isEqualTo("alice-sub");
        mvc.perform(get("/api/properties/" + id).with(BOB)).andExpect(status().isNotFound());
    }

    @Test
    void responseDoesNotExposeOwnerId() throws Exception {
        var id = create(ALICE, "Alice farm", "");

        mvc.perform(get("/api/properties/" + id).with(ALICE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ownerId").doesNotExist())
                .andExpect(jsonPath("$.owner_id").doesNotExist());
    }

    @Test
    void landownerListContainsOnlyOwnProperties() throws Exception {
        create(ALICE, "A1", "");
        create(ALICE, "A2", "");
        create(BOB, "B1", "");
        insertLegacy("Legacy");

        mvc.perform(get("/api/properties").with(ALICE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.content[*].title").value(org.hamcrest.Matchers.containsInAnyOrder("A1", "A2")));
        mvc.perform(get("/api/properties").with(BOB))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].title").value("B1"));
    }

    @Test
    void landownerWithNoPropertiesGetsAnEmptyPage() throws Exception {
        create(ALICE, "A1", "");
        insertLegacy("Legacy");

        mvc.perform(get("/api/properties").with(landowner("carol-sub")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0))
                .andExpect(jsonPath("$.content").isEmpty());
    }

    @Test
    void landownerGets404ForAnotherUsersPropertyAndForLegacyOnes() throws Exception {
        var bobs = create(BOB, "B1", "");
        var legacy = insertLegacy("Legacy").toString();
        var missing = UUID.randomUUID().toString();

        var notFoundBodies = List.of(bobs, legacy, missing).stream().map(id -> {
            try {
                return mvc.perform(get("/api/properties/" + id).with(ALICE))
                        .andExpect(status().isNotFound())
                        .andExpect(jsonPath("$.status").value(404))
                        .andReturn().getResponse().getContentAsString().replace(id, "<id>");
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }).toList();
        // Indistinguishable from "does not exist": existence is not revealed.
        assertThat(notFoundBodies).allMatch(b -> b.equals(notFoundBodies.get(0)));
    }

    @Test
    void landownerCanReadOwnProperty() throws Exception {
        var id = create(ALICE, "A1", "");

        mvc.perform(get("/api/properties/" + id).with(ALICE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("A1"));
    }

    @Test
    void officerListsOwnedAndLegacyPropertiesAndReadsAny() throws Exception {
        var a = create(ALICE, "A1", "");
        var b = create(BOB, "B1", "");
        var legacy = insertLegacy("Legacy").toString();

        mvc.perform(get("/api/properties").with(OFFICER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.content[*].title").value(org.hamcrest.Matchers.containsInAnyOrder("A1", "B1", "Legacy")));
        for (var id : List.of(a, b, legacy)) {
            mvc.perform(get("/api/properties/" + id).with(OFFICER)).andExpect(status().isOk());
        }
    }

    @Test
    void officerCannotRegisterThroughTheLandownerEndpoint() throws Exception {
        mvc.perform(post("/api/properties").with(OFFICER).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"X","areaHectares":10,"latitude":38.7,"longitude":-9.1,"cropType":"Olive"}"""))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));
        assertThat(jdbc.queryForObject("select count(*) from property", Integer.class)).isZero();
    }

    @Test
    void paginationAndSortingStayCorrectWithOwnerFiltering() throws Exception {
        for (var title : List.of("e", "b", "d", "a", "c")) {
            create(ALICE, title, "");
        }
        for (int i = 0; i < 4; i++) {
            create(BOB, "bob" + i, "");
        }
        insertLegacy("legacy");

        // Totals count only Alice's rows (counted in SQL), pages are consistent and sorted.
        mvc.perform(get("/api/properties?size=2&page=0&sort=title,asc").with(ALICE))
                .andExpect(jsonPath("$.totalElements").value(5))
                .andExpect(jsonPath("$.totalPages").value(3));
        assertThat(titles("/api/properties?size=2&page=0&sort=title,asc")).containsExactly("a", "b");
        assertThat(titles("/api/properties?size=2&page=1&sort=title,asc")).containsExactly("c", "d");
        assertThat(titles("/api/properties?size=2&page=2&sort=title,asc")).containsExactly("e");
        assertThat(titles("/api/properties?size=2&page=0&sort=title,desc")).containsExactly("e", "d");
        // Officer pagination covers everything.
        mvc.perform(get("/api/properties?size=4&page=0").with(OFFICER))
                .andExpect(jsonPath("$.totalElements").value(10))
                .andExpect(jsonPath("$.totalPages").value(3));
    }

    @Test
    void landownersCannotUseReviewEndpointsEvenForTheirOwnProperties() throws Exception {
        var own = create(ALICE, "A1", "");

        mvc.perform(post("/api/properties/" + own + "/reviews").with(ALICE)).andExpect(status().isForbidden());
        mvc.perform(get("/api/properties/" + own + "/reviews/latest").with(ALICE)).andExpect(status().isForbidden());
    }

    @Test
    void officersReachReviewEndpointsForAnyPropertyIncludingLegacy() throws Exception {
        var legacy = insertLegacy("Legacy").toString();

        // No review exists yet: 404 (not 403) proves the officer passed authorization and ownership.
        mvc.perform(get("/api/properties/" + legacy + "/reviews/latest").with(OFFICER)).andExpect(status().isNotFound());
        mvc.perform(get("/api/properties/" + UUID.randomUUID() + "/reviews/latest").with(OFFICER)).andExpect(status().isNotFound());
    }
}
