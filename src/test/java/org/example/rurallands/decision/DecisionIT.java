package org.example.rurallands.decision;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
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

/** Officer decisions end to end on a real PostgreSQL (throwaway Testcontainers database). Skipped without Docker. */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest
@AutoConfigureMockMvc
class DecisionIT {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(
            DockerImageName.parse(new ImageFromDockerfile("rurallands-postgres-it", false)
                    .withDockerfile(Path.of("docker/postgres/Dockerfile")).get())
                    .asCompatibleSubstituteFor("postgres"));

    static RequestPostProcessor user(String sub, String... roles) {
        var authorities = java.util.Arrays.stream(roles)
                .map(r -> (org.springframework.security.core.GrantedAuthority) new SimpleGrantedAuthority("ROLE_" + r))
                .toArray(org.springframework.security.core.GrantedAuthority[]::new);
        return jwt().jwt(j -> j.subject(sub)).authorities(authorities);
    }

    static final RequestPostProcessor ALICE = user("alice-sub", "LANDOWNER");
    static final RequestPostProcessor OFFICER = user("officer-sub", "OFFICER");
    static final RequestPostProcessor OFFICER_2 = user("officer-2-sub", "OFFICER");
    static final RequestPostProcessor ALICE_DUAL_ROLE = user("alice-sub", "LANDOWNER", "OFFICER");

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void cleanDatabase() {
        // Throwaway Testcontainers database. TRUNCATE is used because the audit table refuses DELETE.
        jdbc.execute("truncate property_decision, ai_review, property cascade");
    }

    // ---- helpers ----

    private String registerAs(RequestPostProcessor who) throws Exception {
        var body = mvc.perform(post("/api/properties").with(who).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Quinta","areaHectares":10,"latitude":38.7,"longitude":-9.1,"cropType":"Olive"}"""))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.id");
    }

    private String insertProperty(String ownerOrNull) {
        var id = UUID.randomUUID();
        jdbc.update("""
                insert into property (id, title, area_hectares, location, crop_type, status, created_at, updated_at, owner_id)
                values (?, 'Seeded', 5, ST_SetSRID(ST_MakePoint(-9.1, 38.7), 4326), 'Wheat', 'SUBMITTED', now(), now(), ?)""",
                id, ownerOrNull);
        return id.toString();
    }

    private UUID insertAiReview(String propertyId, String suggested, String createdAt) {
        var id = UUID.randomUUID();
        jdbc.update("""
                insert into ai_review (id, property_id, model_name, prompt_version, suggested_status, warnings_json, attempts, created_at)
                values (?, ?::uuid, 'm', 'v1', ?, '[]'::jsonb, 1, ?::timestamptz)""", id, propertyId, suggested, createdAt);
        return id;
    }

    private String decide(String propertyId, RequestPostProcessor who, String json, int expectedStatus) throws Exception {
        return mvc.perform(post("/api/properties/" + propertyId + "/decisions").with(who)
                        .contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().is(expectedStatus)).andReturn().getResponse().getContentAsString();
    }

    private String statusOf(String id) {
        return jdbc.queryForObject("select status from property where id = ?::uuid", String.class, id);
    }

    private int decisionCount(String id) {
        return jdbc.queryForObject("select count(*) from property_decision where property_id = ?::uuid", Integer.class, id);
    }

    private void assertStatusMatchesDecision(String id) {
        var decision = jdbc.queryForObject("select decision from property_decision where property_id = ?::uuid", String.class, id);
        assertThat(statusOf(id)).isEqualTo(decision);
    }

    // ---- approve / reject ----

    @Test
    void officerApprovesAnotherLandownersProperty() throws Exception {
        var id = registerAs(ALICE);
        var before = jdbc.queryForObject("select updated_at from property where id = ?::uuid", Timestamp.class, id);

        var body = decide(id, OFFICER, "{\"decision\":\"APPROVED\",\"comment\":\"Documents verified\"}", 201);

        assertThat((String) JsonPath.read(body, "$.decision")).isEqualTo("APPROVED");
        assertThat((String) JsonPath.read(body, "$.officerId")).isEqualTo("officer-sub");
        assertThat((String) JsonPath.read(body, "$.comment")).isEqualTo("Documents verified");
        assertThat((String) JsonPath.read(body, "$.propertyId")).isEqualTo(id);
        assertThat(statusOf(id)).isEqualTo("APPROVED");
        assertThat(decisionCount(id)).isEqualTo(1);
        assertStatusMatchesDecision(id);
        assertThat(jdbc.queryForObject("select updated_at from property where id = ?::uuid", Timestamp.class, id)).isAfter(before);
        mvc.perform(get("/api/properties/" + id).with(OFFICER)).andExpect(jsonPath("$.status").value("APPROVED"));
    }

    @Test
    void correctionsRequestedIsRecordedAndThePropertyCanStillBeApproved() throws Exception {
        var id = registerAs(ALICE);

        decide(id, OFFICER, "{\"decision\":\"CORRECTIONS_REQUESTED\",\"comment\":\"Upload a clearer boundary photo\"}", 201);
        assertThat(statusOf(id)).isEqualTo("CORRECTIONS_REQUESTED");

        decide(id, OFFICER, "{\"decision\":\"CORRECTIONS_REQUESTED\"}", 400);
        decide(id, OFFICER, "{\"decision\":\"APPROVED\",\"comment\":\"Photo now fine\"}", 201);

        assertThat(statusOf(id)).isEqualTo("APPROVED");
        assertThat(decisionCount(id)).isEqualTo(2);
        decide(id, OFFICER, "{\"decision\":\"CORRECTIONS_REQUESTED\",\"comment\":\"Too late for this\"}", 409);
    }

    @Test
    void officerRejectsWithAComment() throws Exception {
        var id = registerAs(ALICE);

        decide(id, OFFICER, "{\"decision\":\"REJECTED\",\"comment\":\"Boundaries unclear in photo\"}", 201);

        assertThat(statusOf(id)).isEqualTo("REJECTED");
        assertStatusMatchesDecision(id);
        mvc.perform(get("/api/properties/" + id + "/decisions").with(OFFICER))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].decision").value("REJECTED"))
                .andExpect(jsonPath("$[0].comment").value("Boundaries unclear in photo"))
                .andExpect(jsonPath("$[0].officerId").value("officer-sub"));
    }

    @Test
    void approvalNeedsNoComment() throws Exception {
        var id = registerAs(ALICE);

        var body = decide(id, OFFICER, "{\"decision\":\"APPROVED\"}", 201);

        assertThat((Object) JsonPath.read(body, "$.comment")).isNull();
    }

    // ---- validation ----

    @Test
    void invalidRequestsAre400AndChangeNothing() throws Exception {
        var id = registerAs(ALICE);

        for (var json : List.of(
                "{}",
                "{\"decision\":\"MAYBE\"}",
                "{\"decision\":\"REJECTED\"}",
                "{\"decision\":\"REJECTED\",\"comment\":\"\"}",
                "{\"decision\":\"REJECTED\",\"comment\":\"          \"}",
                "{\"decision\":\"REJECTED\",\"comment\":\"123456789\"}",
                "{\"decision\":\"REJECTED\",\"comment\":\"" + "x".repeat(2001) + "\"}",
                "{\"decision\":\"APPROVED\",\"comment\":\"" + "x".repeat(2001) + "\"}")) {
            decide(id, OFFICER, json, 400);
        }
        assertThat(statusOf(id)).isEqualTo("SUBMITTED");
        assertThat(decisionCount(id)).isZero();
        // Boundaries are accepted.
        decide(id, OFFICER, "{\"decision\":\"REJECTED\",\"comment\":\"" + "x".repeat(2000) + "\"}", 201);
    }

    @Test
    void submittedOfficerIdAndOwnerIdAreNeverTrusted() throws Exception {
        var id = registerAs(ALICE);

        decide(id, OFFICER, "{\"decision\":\"APPROVED\",\"officerId\":\"attacker\",\"ownerId\":\"officer-sub\"}", 201);

        assertThat(jdbc.queryForObject("select officer_id from property_decision where property_id = ?::uuid", String.class, id))
                .isEqualTo("officer-sub");
        assertThat(jdbc.queryForObject("select owner_id from property where id = ?::uuid", String.class, id)).isEqualTo("alice-sub");
    }

    // ---- authorization ----

    @Test
    void landownerAndAnonymousAreRefused() throws Exception {
        var id = registerAs(ALICE);
        var json = "{\"decision\":\"APPROVED\"}";

        decide(id, ALICE, json, 403); // even for their own property
        mvc.perform(get("/api/properties/" + id + "/decisions").with(ALICE)).andExpect(status().isForbidden());
        mvc.perform(post("/api/properties/" + id + "/decisions").contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/properties/" + id + "/decisions")).andExpect(status().isUnauthorized());
        assertThat(statusOf(id)).isEqualTo("SUBMITTED");
        assertThat(decisionCount(id)).isZero();
    }

    @Test
    void officerCannotDecideAPropertyTheyOwn() throws Exception {
        var id = insertProperty("officer-sub"); // owned by the officer's own subject

        decide(id, OFFICER, "{\"decision\":\"APPROVED\"}", 403);

        assertThat(statusOf(id)).isEqualTo("SUBMITTED");
        assertThat(decisionCount(id)).isZero();
    }

    @Test
    void dualRoleUserCannotDecideTheirOwnPropertyButCanDecideOthers() throws Exception {
        var own = registerAs(ALICE_DUAL_ROLE);
        var others = registerAs(user("bob-sub", "LANDOWNER"));

        decide(own, ALICE_DUAL_ROLE, "{\"decision\":\"APPROVED\"}", 403);
        decide(others, ALICE_DUAL_ROLE, "{\"decision\":\"APPROVED\"}", 201);

        assertThat(statusOf(own)).isEqualTo("SUBMITTED");
        assertThat(decisionCount(own)).isZero();
        assertThat(statusOf(others)).isEqualTo("APPROVED");
    }

    @Test
    void legacyPropertyWithoutOwnerCanBeDecidedByAnOfficer() throws Exception {
        var id = insertProperty(null);

        decide(id, OFFICER, "{\"decision\":\"APPROVED\"}", 201);

        assertThat(statusOf(id)).isEqualTo("APPROVED");
        assertStatusMatchesDecision(id);
    }

    @Test
    void unknownPropertyIs404() throws Exception {
        var id = UUID.randomUUID().toString();

        decide(id, OFFICER, "{\"decision\":\"APPROVED\"}", 404);
        mvc.perform(get("/api/properties/" + id + "/decisions").with(OFFICER)).andExpect(status().isNotFound());
    }

    // ---- terminal decisions / duplicates ----

    @Test
    void duplicateAndConflictingSecondDecisionsAre409AndHistoryIsUnchanged() throws Exception {
        var id = registerAs(ALICE);
        decide(id, OFFICER, "{\"decision\":\"APPROVED\",\"comment\":\"first\"}", 201);

        decide(id, OFFICER, "{\"decision\":\"APPROVED\",\"comment\":\"first\"}", 409);          // duplicate submission
        var body = decide(id, OFFICER_2, "{\"decision\":\"REJECTED\",\"comment\":\"Changed my mind\"}", 409); // reversal attempt

        assertThat((String) JsonPath.read(body, "$.title")).isEqualTo("Conflict");
        assertThat(statusOf(id)).isEqualTo("APPROVED");
        assertThat(decisionCount(id)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select comment from property_decision where property_id = ?::uuid", String.class, id))
                .isEqualTo("first");
    }

    @Test
    void concurrentDecisionsProduceExactlyOneWinner() throws Exception {
        int threads = 8;
        var id = registerAs(ALICE);
        var pool = Executors.newFixedThreadPool(threads);
        var ready = new CountDownLatch(threads);
        var go = new CountDownLatch(1);
        var results = new ArrayList<java.util.concurrent.Future<Integer>>();
        for (int i = 0; i < threads; i++) {
            final int n = i;
            results.add(pool.submit(() -> {
                var json = n % 2 == 0
                        ? "{\"decision\":\"APPROVED\",\"comment\":\"approved by " + n + "\"}"
                        : "{\"decision\":\"REJECTED\",\"comment\":\"rejected by officer " + n + "\"}";
                ready.countDown();
                go.await();
                return mvc.perform(post("/api/properties/" + id + "/decisions").with(user("officer-" + n, "OFFICER"))
                                .contentType(MediaType.APPLICATION_JSON).content(json))
                        .andReturn().getResponse().getStatus();
            }));
        }
        ready.await();
        go.countDown();
        var statuses = new ArrayList<Integer>();
        for (var f : results) {
            statuses.add(f.get(60, TimeUnit.SECONDS));
        }
        pool.shutdown();

        assertThat(statuses.stream().filter(s -> s == 201)).hasSize(1);
        assertThat(statuses.stream().filter(s -> s == 409)).hasSize(threads - 1);
        assertThat(decisionCount(id)).isEqualTo(1);
        assertStatusMatchesDecision(id);
    }

    // ---- AI snapshot ----

    @Test
    void latestAiReviewIsSnapshottedAndNeverRequired() throws Exception {
        var withAi = registerAs(ALICE);
        insertAiReview(withAi, "READY", "2026-01-01T10:00:00Z");
        var latest = insertAiReview(withAi, "REJECT", "2026-01-02T10:00:00Z");
        var withoutAi = registerAs(ALICE);

        // Officer approves although the AI suggested REJECT, with no comment: allowed.
        var body = decide(withAi, OFFICER, "{\"decision\":\"APPROVED\"}", 201);
        var bodyNoAi = decide(withoutAi, OFFICER, "{\"decision\":\"APPROVED\"}", 201);

        assertThat((String) JsonPath.read(body, "$.aiReviewId")).isEqualTo(latest.toString());
        assertThat((String) JsonPath.read(body, "$.aiSuggestedStatus")).isEqualTo("REJECT");
        assertThat((Object) JsonPath.read(bodyNoAi, "$.aiReviewId")).isNull();
        assertThat((Object) JsonPath.read(bodyNoAi, "$.aiSuggestedStatus")).isNull();
        assertThat(statusOf(withAi)).isEqualTo("APPROVED");
    }

    // ---- landowners learn nothing beyond the status ----

    @Test
    void landownerSeesTheStatusButNoDecisionDetails() throws Exception {
        var id = registerAs(ALICE);
        insertAiReview(id, "REJECT", "2026-01-02T10:00:00Z");
        decide(id, OFFICER, "{\"decision\":\"REJECTED\",\"comment\":\"Internal reason for rejection\"}", 201);

        var detail = mvc.perform(get("/api/properties/" + id).with(ALICE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("REJECTED"))
                .andReturn().getResponse().getContentAsString();
        var list = mvc.perform(get("/api/properties").with(ALICE)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();

        for (var json : List.of(detail, list)) {
            assertThat(json).doesNotContain("Internal reason", "officer-sub", "officerId", "comment", "aiSuggestedStatus", "aiReviewId");
        }
    }

    // ---- audit trail is append-only ----

    @Test
    void auditRowsCannotBeChangedOrDeleted() throws Exception {
        var id = registerAs(ALICE);
        decide(id, OFFICER, "{\"decision\":\"REJECTED\",\"comment\":\"Reason that must survive\"}", 201);

        assertThatThrownBy(() -> jdbc.update("update property_decision set comment = 'tampered'"))
                .hasMessageContaining("append-only");
        assertThatThrownBy(() -> jdbc.update("update property_decision set officer_id = 'someone-else'"))
                .hasMessageContaining("append-only");
        assertThatThrownBy(() -> jdbc.update("delete from property_decision")).hasMessageContaining("append-only");

        assertThat(jdbc.queryForObject("select comment from property_decision where property_id = ?::uuid", String.class, id))
                .isEqualTo("Reason that must survive");
        assertThat(jdbc.queryForObject("select officer_id from property_decision where property_id = ?::uuid", String.class, id))
                .isEqualTo("officer-sub");
    }
}
