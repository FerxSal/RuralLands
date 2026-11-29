package org.example.rurallands.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.example.rurallands.property.PropertyController;
import org.example.rurallands.property.PropertyResponse;
import org.example.rurallands.property.PropertyService;
import org.example.rurallands.property.PropertyStatus;
import org.example.rurallands.review.PropertyReviewService;
import org.example.rurallands.review.ReviewController;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/** The real SecurityConfig (chain, validators, role mapping, CORS) over the real controllers, with a test signing key. */
@WebMvcTest(controllers = {PropertyController.class, ReviewController.class,
        org.example.rurallands.decision.DecisionController.class})
@Import({SecurityConfig.class, SecurityConfigTest.TestKeys.class})
@TestPropertySource(properties = {
        "rurallands.security.issuer-uri=" + TestTokens.ISSUER,
        "rurallands.security.allowed-client-ids=" + TestTokens.CLIENT_ID,
        "rurallands.security.cors.allowed-origins=http://localhost:4200"})
class SecurityConfigTest {

    static final TestTokens TOKENS = new TestTokens();
    static final String LANDOWNER = "landowner-sub";
    static final String OFFICER = "officer-sub";

    @TestConfiguration
    static class TestKeys {
        /** Stands in for the issuer's JWKS but applies the production validators. */
        @Bean @Primary
        JwtDecoder testJwtDecoder(SecurityProperties props) {
            var decoder = NimbusJwtDecoder.withPublicKey(TOKENS.publicKey()).build();
            decoder.setJwtValidator(SecurityConfig.accessTokenValidator(props));
            return decoder;
        }
    }

    @Autowired MockMvc mvc;
    @Autowired JwtDecoder decoder;
    @Autowired JwtAuthenticationConverter converter;
    @MockitoBean PropertyService properties;
    @MockitoBean PropertyReviewService reviews;
    @MockitoBean org.example.rurallands.decision.DecisionService decisions;

    /** Spring Security 7 also adds a FACTOR_BEARER marker authority; only ROLE_* matter for authorization here. */
    private static List<String> roles(java.util.Collection<? extends GrantedAuthority> authorities) {
        return authorities.stream().map(GrantedAuthority::getAuthority).filter(a -> a.startsWith("ROLE_")).toList();
    }

    private static String bearer(String token) {
        return "Bearer " + token;
    }

    // ---- 401: no / bad credentials ----

    @Test
    void noTokenIs401ProblemDetailWithBearerChallenge() throws Exception {
        mvc.perform(get("/api/properties"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, org.hamcrest.Matchers.startsWith("Bearer")))
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, org.hamcrest.Matchers.containsString("application/problem+json")))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.title").value("Unauthorized"));
    }

    @Test
    void malformedTokenIs401() throws Exception {
        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, bearer("abc.def.ghi")))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));
    }

    @Test
    void tokenSignedByAnotherKeyIs401() throws Exception {
        mvc.perform(get("/api/properties")
                        .header(HttpHeaders.AUTHORIZATION, bearer(TOKENS.forged(OFFICER, List.of("OFFICER")))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void wrongIssuerIs401() throws Exception {
        var token = TOKENS.token(OFFICER, List.of("OFFICER"), c -> c.issuer("https://evil.test/realms/rurallands"));
        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void wrongClientIdIs401() throws Exception {
        var token = TOKENS.token(OFFICER, List.of("OFFICER"), c -> c.claim("client_id", "some-other-app"));
        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void missingClientIdIs401() throws Exception {
        var token = TOKENS.token(OFFICER, List.of("OFFICER"), c -> c.claim("client_id", null));
        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void idTokenIsRejected() throws Exception {
        // ID tokens carry token_use=id and an aud instead of client_id.
        var token = TOKENS.token(OFFICER, List.of("OFFICER"),
                c -> c.claim("token_use", "id").claim("client_id", null).audience(TestTokens.CLIENT_ID));
        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void tokenWithoutTokenUseIsRejected() throws Exception {
        var token = TOKENS.token(OFFICER, List.of("OFFICER"), c -> c.claim("token_use", null));
        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void expiredTokenIsRejected() throws Exception {
        var past = java.util.Date.from(Instant.now().minusSeconds(3600));
        var token = TOKENS.token(OFFICER, List.of("OFFICER"),
                c -> c.issueTime(java.util.Date.from(Instant.now().minusSeconds(4500))).expirationTime(past));
        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void basicAuthAndLoginPageDoNotExist() throws Exception {
        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, "Basic Zm9vOmJhcg=="))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, org.hamcrest.Matchers.startsWith("Bearer")));
        mvc.perform(get("/login")).andExpect(status().isUnauthorized());
    }

    // ---- 200 / role mapping ----

    @Test
    void landownerTokenIsAuthenticatedWithRoleLandowner() throws Exception {
        var token = TOKENS.token(LANDOWNER, List.of("LANDOWNER"));
        when(properties.list(any(), any())).thenReturn(Page.empty());

        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isOk());

        var auth = converter.convert(decoder.decode(token));
        assertThat(auth.getName()).isEqualTo(LANDOWNER);
        assertThat(roles(auth.getAuthorities())).containsExactly("ROLE_LANDOWNER");
    }

    @Test
    void officerTokenIsAuthenticatedWithRoleOfficer() throws Exception {
        var token = TOKENS.token(OFFICER, List.of("OFFICER"));
        when(properties.list(any(), any())).thenReturn(Page.empty());

        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isOk());

        var auth = converter.convert(decoder.decode(token));
        assertThat(auth.getName()).isEqualTo(OFFICER);
        assertThat(roles(auth.getAuthorities())).containsExactly("ROLE_OFFICER");
    }

    @Test
    void onlyKnownGroupsBecomeAuthorities() throws Exception {
        var token = TOKENS.token("multi", List.of("OFFICER", "LANDOWNER", "admins", "officer", "ROLE_ADMIN"));
        var auth = converter.convert(decoder.decode(token));
        assertThat(roles(auth.getAuthorities())).containsExactlyInAnyOrder("ROLE_OFFICER", "ROLE_LANDOWNER");
    }

    @Test
    void validTokenWithoutKnownRoleIs403ProblemDetail() throws Exception {
        var token = TOKENS.token("nobody", List.of("admins"));
        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isForbidden())
                .andExpect(header().string(HttpHeaders.CONTENT_TYPE, org.hamcrest.Matchers.containsString("application/problem+json")))
                .andExpect(jsonPath("$.status").value(403));
    }

    @Test
    void tokenWithoutGroupsClaimIs403() throws Exception {
        var token = TOKENS.token("nobody", List.of(), c -> c.claim("cognito:groups", null));
        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isForbidden());
    }

    // ---- reviews are officer-only ----

    @Test
    void landownerCannotUseReviewEndpoints() throws Exception {
        var landowner = bearer(TOKENS.token(LANDOWNER, List.of("LANDOWNER")));
        var id = UUID.randomUUID();
        mvc.perform(post("/api/properties/" + id + "/reviews").header(HttpHeaders.AUTHORIZATION, landowner))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));
        mvc.perform(get("/api/properties/" + id + "/reviews/latest").header(HttpHeaders.AUTHORIZATION, landowner))
                .andExpect(status().isForbidden());
        org.mockito.Mockito.verifyNoInteractions(reviews);
    }

    @Test
    void anonymousReviewCallsAre401() throws Exception {
        var id = UUID.randomUUID();
        mvc.perform(post("/api/properties/" + id + "/reviews")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/properties/" + id + "/reviews/latest")).andExpect(status().isUnauthorized());
    }

    @Test
    void officerReachesReviewEndpoints() throws Exception {
        var id = UUID.randomUUID();
        when(reviews.latest(any(), any())).thenThrow(new org.example.rurallands.review.ReviewNotFoundException(id));

        // 404 from the controller means the request passed security.
        mvc.perform(get("/api/properties/" + id + "/reviews/latest")
                        .header(HttpHeaders.AUTHORIZATION, bearer(TOKENS.token(OFFICER, List.of("OFFICER")))))
                .andExpect(status().isNotFound());
    }

    // ---- decisions are officer-only ----

    private static final String DECISION_BODY = "{\"decision\":\"APPROVED\",\"comment\":\"ok\"}";

    @Test
    void landownerCannotUseDecisionEndpoints() throws Exception {
        var landowner = bearer(TOKENS.token(LANDOWNER, List.of("LANDOWNER")));
        var id = UUID.randomUUID();
        mvc.perform(post("/api/properties/" + id + "/decisions").header(HttpHeaders.AUTHORIZATION, landowner)
                        .contentType(MediaType.APPLICATION_JSON).content(DECISION_BODY))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));
        mvc.perform(get("/api/properties/" + id + "/decisions").header(HttpHeaders.AUTHORIZATION, landowner))
                .andExpect(status().isForbidden());
        org.mockito.Mockito.verifyNoInteractions(decisions);
    }

    @Test
    void anonymousDecisionCallsAre401() throws Exception {
        var id = UUID.randomUUID();
        mvc.perform(post("/api/properties/" + id + "/decisions").contentType(MediaType.APPLICATION_JSON).content(DECISION_BODY))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/properties/" + id + "/decisions")).andExpect(status().isUnauthorized());
    }

    @Test
    void officerDecisionPassesTheTokenSubjectAndNeedsNoCsrf() throws Exception {
        var id = UUID.randomUUID();
        when(decisions.decide(any(), any(), any())).thenReturn(new org.example.rurallands.decision.DecisionResponse(
                UUID.randomUUID(), id, org.example.rurallands.decision.DecisionType.APPROVED, null, "officer-sub",
                Instant.now(), null, null));

        mvc.perform(post("/api/properties/" + id + "/decisions")
                        .header(HttpHeaders.AUTHORIZATION, bearer(TOKENS.token("officer-sub", List.of("OFFICER"))))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"APPROVED\",\"officerId\":\"attacker\",\"ownerId\":\"attacker\"}"))
                .andExpect(status().isCreated())
                .andExpect(header().string(HttpHeaders.LOCATION, "/api/properties/" + id + "/decisions"));

        var caller = org.mockito.ArgumentCaptor.forClass(org.example.rurallands.property.Caller.class);
        org.mockito.Mockito.verify(decisions).decide(org.mockito.ArgumentMatchers.eq(id), any(), caller.capture());
        assertThat(caller.getValue().subject()).isEqualTo("officer-sub");
        assertThat(caller.getValue().officer()).isTrue();
    }

    @Test
    void invalidDecisionBodiesAre400BeforeTheServiceIsCalled() throws Exception {
        var officer = bearer(TOKENS.token(OFFICER, List.of("OFFICER")));
        var path = "/api/properties/" + UUID.randomUUID() + "/decisions";
        for (var body : List.of("{}", "{\"decision\":\"MAYBE\"}", "{\"decision\":\"REJECTED\"}",
                "{\"decision\":\"REJECTED\",\"comment\":\"short\"}", "not json")) {
            mvc.perform(post(path).header(HttpHeaders.AUTHORIZATION, officer)
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.status").value(400));
        }
        org.mockito.Mockito.verifyNoInteractions(decisions);
    }

    @Test
    void conflictsAndOwnerConflictsMapToProblemDetails() throws Exception {
        var officer = bearer(TOKENS.token(OFFICER, List.of("OFFICER")));
        var id = UUID.randomUUID();
        when(decisions.decide(any(), any(), any()))
                .thenThrow(new org.example.rurallands.property.PropertyAlreadyDecidedException(id))
                .thenThrow(new org.springframework.security.access.AccessDeniedException("You cannot decide a property you registered."))
                .thenThrow(new org.example.rurallands.property.PropertyNotFoundException(id));
        var path = "/api/properties/" + id + "/decisions";

        for (int expected : new int[] {409, 403, 404}) {
            mvc.perform(post(path).header(HttpHeaders.AUTHORIZATION, officer)
                            .contentType(MediaType.APPLICATION_JSON).content(DECISION_BODY))
                    .andExpect(status().is(expected))
                    .andExpect(header().string(HttpHeaders.CONTENT_TYPE, org.hamcrest.Matchers.containsString("application/problem+json")))
                    .andExpect(jsonPath("$.status").value(expected));
        }
    }

    // ---- CSRF ----

    @Test
    void postWithBearerWorksWithoutCsrfToken() throws Exception {
        var created = new PropertyResponse(UUID.randomUUID(), "Quinta", new BigDecimal("12.5"), 38.7, -9.1,
                "Olive", null, PropertyStatus.SUBMITTED, Instant.now());
        when(properties.create(any(), any())).thenReturn(created);

        mvc.perform(post("/api/properties")
                        .header(HttpHeaders.AUTHORIZATION, bearer(TOKENS.token(LANDOWNER, List.of("LANDOWNER"))))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Quinta","areaHectares":12.5,"latitude":38.7,"longitude":-9.1,"cropType":"Olive"}"""))
                .andExpect(status().isCreated());
    }

    @Test
    void createPassesTheTokenSubjectAsOwnerAndLandownerRole() throws Exception {
        when(properties.create(any(), any())).thenReturn(new PropertyResponse(UUID.randomUUID(), "Quinta",
                new BigDecimal("12.5"), 38.7, -9.1, "Olive", null, PropertyStatus.SUBMITTED, Instant.now()));

        mvc.perform(post("/api/properties")
                        .header(HttpHeaders.AUTHORIZATION, bearer(TOKENS.token("sub-from-jwt", List.of("LANDOWNER"))))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Quinta","areaHectares":12.5,"latitude":38.7,"longitude":-9.1,"cropType":"Olive","ownerId":"attacker"}"""))
                .andExpect(status().isCreated());

        var caller = org.mockito.ArgumentCaptor.forClass(org.example.rurallands.property.Caller.class);
        org.mockito.Mockito.verify(properties).create(any(), caller.capture());
        assertThat(caller.getValue().subject()).isEqualTo("sub-from-jwt");
        assertThat(caller.getValue().landowner()).isTrue();
        assertThat(caller.getValue().officer()).isFalse();
    }

    @Test
    void officerCannotRegisterProperties() throws Exception {
        mvc.perform(post("/api/properties")
                        .header(HttpHeaders.AUTHORIZATION, bearer(TOKENS.token(OFFICER, List.of("OFFICER"))))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Quinta","areaHectares":12.5,"latitude":38.7,"longitude":-9.1,"cropType":"Olive"}"""))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));
        org.mockito.Mockito.verifyNoInteractions(properties);
    }

    @Test
    void tokenWithoutSubjectIs401() throws Exception {
        var token = TOKENS.token("x", List.of("LANDOWNER"), c -> c.subject(null));
        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isUnauthorized());
        var blank = TOKENS.token("x", List.of("LANDOWNER"), c -> c.subject("  "));
        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, bearer(blank)))
                .andExpect(status().isUnauthorized());
        var tooLong = TOKENS.token("x", List.of("LANDOWNER"), c -> c.subject("s".repeat(256)));
        mvc.perform(get("/api/properties").header(HttpHeaders.AUTHORIZATION, bearer(tooLong)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void postWithoutTokenIs401NotCsrf403() throws Exception {
        mvc.perform(post("/api/properties").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized());
    }

    // ---- CORS ----

    @Test
    void preflightFromAngularDevOriginIsAllowed() throws Exception {
        mvc.perform(options("/api/properties")
                        .header(HttpHeaders.ORIGIN, "http://localhost:4200")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "authorization,content-type"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:4200"))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_METHODS, org.hamcrest.Matchers.containsString("POST")))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_HEADERS,
                        org.hamcrest.Matchers.containsStringIgnoringCase("Authorization")))
                .andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS));
    }

    @Test
    void preflightFromOtherOriginIsRejected() throws Exception {
        mvc.perform(options("/api/properties")
                        .header(HttpHeaders.ORIGIN, "https://evil.example")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET"))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN));
    }

    @Test
    void preflightWithDisallowedMethodIsRejected() throws Exception {
        mvc.perform(options("/api/properties")
                        .header(HttpHeaders.ORIGIN, "http://localhost:4200")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "DELETE"))
                .andExpect(status().isForbidden());
    }

    @Test
    void actualRequestFromAngularOriginGetsCorsHeader() throws Exception {
        when(properties.list(any(), any())).thenReturn(Page.empty());
        mvc.perform(get("/api/properties")
                        .header(HttpHeaders.ORIGIN, "http://localhost:4200")
                        .header(HttpHeaders.AUTHORIZATION, bearer(TOKENS.token(OFFICER, List.of("OFFICER")))))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:4200"));
    }
}
