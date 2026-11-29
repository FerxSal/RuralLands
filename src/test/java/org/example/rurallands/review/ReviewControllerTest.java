package org.example.rurallands.review;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.example.rurallands.property.PropertyNotFoundException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(ReviewController.class)
class ReviewControllerTest {

    static final org.springframework.test.web.servlet.request.RequestPostProcessor OFFICER = jwt()
            .jwt(j -> j.subject("officer-sub"))
            .authorities(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_OFFICER"));

    @Autowired MockMvc mvc;
    @MockitoBean PropertyReviewService service;

    @Test
    void runReturns201WithSuggestion() throws Exception {
        var id = UUID.randomUUID();
        when(service.review(eq(id), any())).thenReturn(new ReviewRun(new ReviewResponse(UUID.randomUUID(), id, "m",
                "property-review-v1", SuggestedStatus.NEEDS_REVIEW, null, List.of("w"), 2, Instant.now()), true));

        mvc.perform(post("/api/properties/" + id + "/reviews").with(csrf()).with(OFFICER))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.suggestedStatus").value("NEEDS_REVIEW"))
                .andExpect(jsonPath("$.promptVersion").value("property-review-v1"));
    }

    @Test
    void missingReviewReturns404ProblemDetail() throws Exception {
        var id = UUID.randomUUID();
        when(service.latest(eq(id), any())).thenThrow(new ReviewNotFoundException(id));

        mvc.perform(get("/api/properties/" + id + "/reviews/latest").with(OFFICER))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    void unknownPropertyReturns404() throws Exception {
        var id = UUID.randomUUID();
        when(service.review(eq(id), any())).thenThrow(new PropertyNotFoundException(id));

        mvc.perform(post("/api/properties/" + id + "/reviews").with(csrf()).with(OFFICER))
                .andExpect(status().isNotFound());
    }

    @Test
    void reusedReviewReturns200() throws Exception {
        var id = UUID.randomUUID();
        when(service.review(eq(id), any())).thenReturn(new ReviewRun(new ReviewResponse(UUID.randomUUID(), id, "m",
                "property-review-v1", SuggestedStatus.READY, null, List.of(), 1, Instant.now()), false));

        mvc.perform(post("/api/properties/" + id + "/reviews").with(csrf()).with(OFFICER))
                .andExpect(status().isOk());
    }
}
