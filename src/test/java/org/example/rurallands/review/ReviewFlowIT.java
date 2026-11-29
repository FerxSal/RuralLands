package org.example.rurallands.review;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Path;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.images.builder.ImageFromDockerfile;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** Whole application (HTTP -> service -> JPA -> PostgreSQL) with a fake model. Skipped without Docker. */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest
@AutoConfigureMockMvc
class ReviewFlowIT {

    static final AtomicInteger MODEL_CALLS = new AtomicInteger();

    @TestConfiguration
    static class FakeModel {
        @Bean @Primary
        AiModelClient fakeModel() {
            return new AiModelClient() {
                public String modelName() { return "fake-model"; }
                public String complete(String system, String user) {
                    MODEL_CALLS.incrementAndGet();
                    return """
                            {"suggestedStatus":"READY",
                             "extractedFields":[{"name":"cropType","value":"Olive","confidence":0.95}],
                             "marketRateEstimate":{"amountPerHectare":null,"currency":null,"confidence":0},
                             "flags":[],"sources":[],"uncertainty":"No soil data.","warnings":[]}""";
                }
            };
        }
    }

    @Container
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(
            DockerImageName.parse(new ImageFromDockerfile("rurallands-postgres-it", false)
                    .withDockerfile(Path.of("docker/postgres/Dockerfile")).get())
                    .asCompatibleSubstituteFor("postgres"));

    @Autowired MockMvc mvc;

    @Test
    void registerReviewReadAndReuse() throws Exception {
        var body = mvc.perform(post("/api/properties").with(jwt().jwt(j -> j.subject("landowner-sub")).authorities(new SimpleGrantedAuthority("ROLE_LANDOWNER"))).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Quinta","areaHectares":12.5,"latitude":38.7,"longitude":-9.1,
                                 "cropType":"Olive","description":"Terraced grove"}"""))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        var id = body.replaceAll(".*\"id\":\"([^\"]+)\".*", "$1");
        int before = MODEL_CALLS.get();

        mvc.perform(post("/api/properties/" + id + "/reviews").with(jwt().jwt(j -> j.subject("officer-sub")).authorities(new SimpleGrantedAuthority("ROLE_OFFICER"))).with(csrf()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.modelName").value("fake-model"))
                .andExpect(jsonPath("$.promptVersion").value("property-review-v1"))
                
                .andExpect(jsonPath("$.result.extractedFields[0].confidence").value(0.95))
                .andExpect(jsonPath("$.attempts").value(1));

        // Second request inside the cooldown reuses the stored review.
        mvc.perform(post("/api/properties/" + id + "/reviews").with(jwt().jwt(j -> j.subject("officer-sub")).authorities(new SimpleGrantedAuthority("ROLE_OFFICER"))).with(csrf()))
                .andExpect(status().isOk());
        org.junit.jupiter.api.Assertions.assertEquals(before + 1, MODEL_CALLS.get());

        mvc.perform(get("/api/properties/" + id + "/reviews/latest").with(jwt().jwt(j -> j.subject("officer-sub")).authorities(new SimpleGrantedAuthority("ROLE_OFFICER"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.suggestedStatus").value("READY"))
                .andExpect(jsonPath("$.result.uncertainty").value("No soil data."));
    }
}
