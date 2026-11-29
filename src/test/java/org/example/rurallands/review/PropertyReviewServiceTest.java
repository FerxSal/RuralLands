package org.example.rurallands.review;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.example.rurallands.property.PropertyResponse;
import org.example.rurallands.property.PropertyService;
import org.example.rurallands.property.PropertyStatus;
import tools.jackson.databind.json.JsonMapper;

class PropertyReviewServiceTest {

    static final String VALID = """
            {"suggestedStatus":"READY",
             "extractedFields":[{"name":"cropType","value":"Olive","confidence":0.9}],
             "marketRateEstimate":{"amountPerHectare":12000,"currency":"EUR","confidence":0.5},
             "flags":[],"sources":[{"title":"INE 2025","reference":"https://example.org/ine"}],
             "uncertainty":"No soil data.","warnings":[]}""";

    final UUID id = UUID.randomUUID();
    final JsonMapper mapper = JsonMapper.builder().build();
    final Deque<Object> replies = new ArrayDeque<>(); // String reply or RuntimeException to throw
    int calls;
    AiReviewRepository repo;
    static final org.example.rurallands.property.Caller CALLER =
            new org.example.rurallands.property.Caller("officer-sub", false, true);
    PropertyService propertiesMock;
    AiModelClient serviceModel() { return model; }
    AiModelClient model;
    PropertyReviewService service;

    @BeforeEach
    void setUp() {
        var properties = propertiesMock = mock(PropertyService.class);
        when(properties.get(id, CALLER)).thenReturn(new PropertyResponse(id, "Quinta", new BigDecimal("10.50"),
                38.7, -9.1, "Olive", null, PropertyStatus.SUBMITTED, Instant.now()));
        repo = mock(AiReviewRepository.class);
        when(repo.save(any(AiReview.class))).thenAnswer(i -> i.getArgument(0));
        model = new AiModelClient() {
            public String modelName() { return "fake-model"; }
            public String complete(String s, String u) {
                calls++;
                var next = replies.poll();
                if (next instanceof RuntimeException e) throw e;
                return (String) next;
            }
        };
        service = new PropertyReviewService(properties, repo, model, new ReviewPrompt(),
                new ReviewOutputValidator(mapper), mapper, Duration.ZERO);
    }

    @Test
    void nonOfficerCallersAreRefusedBeforeAnythingElse() {
        var landowner = new org.example.rurallands.property.Caller("l", true, false);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> service.review(id, landowner))
                .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> service.latest(id, landowner))
                .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
        org.mockito.Mockito.verifyNoInteractions(repo);
        org.junit.jupiter.api.Assertions.assertEquals(0, calls);
    }

    @Test
    void validOutputIsStoredWithModelAndPromptVersion() {
        replies.add(VALID);
        var r = service.review(id, CALLER).review();

        assertThat(calls).isEqualTo(1);
        assertThat(r.modelName()).isEqualTo("fake-model");
        assertThat(r.promptVersion()).isEqualTo("property-review-v1");
        assertThat(r.suggestedStatus()).isEqualTo(SuggestedStatus.READY);
        assertThat(r.result().extractedFields().getFirst().confidence()).isEqualTo(0.9);
        assertThat(r.result().sources()).hasSize(1);
    }

    @Test
    void invalidOutputIsRetriedOnceThenSucceeds() {
        replies.add("not json");
        replies.add(VALID);
        var r = service.review(id, CALLER).review();

        assertThat(calls).isEqualTo(2);
        assertThat(r.attempts()).isEqualTo(2);
        assertThat(r.result()).isNotNull();
        assertThat(r.warnings()).anyMatch(w -> w.contains("Attempt 1"));
    }

    @Test
    void twoInvalidOutputsGiveNeedsReviewWithoutResult() {
        replies.add("{\"suggestedStatus\":\"MAYBE\"}");
        replies.add("garbage");
        var r = service.review(id, CALLER).review();

        assertThat(calls).isEqualTo(2);
        assertThat(r.suggestedStatus()).isEqualTo(SuggestedStatus.NEEDS_REVIEW);
        assertThat(r.result()).isNull();
        assertThat(r.warnings()).anyMatch(w -> w.contains("manual review required"));
    }

    @Test
    void unavailableModelGivesNeedsReview() {
        replies.add(new ModelUnavailableException("down"));
        replies.add(new ModelUnavailableException("down"));
        var r = service.review(id, CALLER).review();

        assertThat(r.suggestedStatus()).isEqualTo(SuggestedStatus.NEEDS_REVIEW);
        assertThat(r.result()).isNull();
    }

    @Test
    void unsourcedPriceIsDiscardedAndReadyDowngraded() {
        replies.add(VALID.replace("[{\"title\":\"INE 2025\",\"reference\":\"https://example.org/ine\"}]", "[]"));
        var r = service.review(id, CALLER).review();

        assertThat(r.result().marketRateEstimate().amountPerHectare()).isNull();
        assertThat(r.suggestedStatus()).isEqualTo(SuggestedStatus.NEEDS_REVIEW);
        assertThat(r.warnings()).anyMatch(w -> w.contains("no cited source"));
    }

    @Test
    void missingFieldDowngradesReady() {
        replies.add(VALID.replace("\"value\":\"Olive\"", "\"value\":null"));
        var r = service.review(id, CALLER).review();

        assertThat(r.suggestedStatus()).isEqualTo(SuggestedStatus.NEEDS_REVIEW);
        assertThat(r.result().extractedFields().getFirst().value()).isNull();
    }

    @Test
    void fencedJsonIsAccepted() {
        replies.add("```json\n" + VALID + "\n```");
        assertThat(service.review(id, CALLER).review().result()).isNotNull();
    }

    @Test
    void retryPromptCarriesTheValidationProblems() {
        var prompts = new java.util.ArrayList<String>();
        AiModelClient recording = new AiModelClient() {
            public String modelName() { return "fake-model"; }
            public String complete(String s, String u) {
                prompts.add(u);
                return prompts.size() == 1 ? "{\"suggestedStatus\":\"MAYBE\"}" : VALID;
            }
        };
        var svc = new PropertyReviewService(propertiesMock, repo, recording, new ReviewPrompt(),
                new ReviewOutputValidator(mapper), mapper, Duration.ZERO);
        svc.review(id, CALLER);

        assertThat(prompts).hasSize(2);
        assertThat(prompts.get(0)).doesNotContain("previous answer was rejected");
        assertThat(prompts.get(1)).contains("previous answer was rejected");
    }

    @Test
    void valueContradictingTheSubmissionDowngradesReady() {
        replies.add(VALID.replace("\"value\":\"Olive\"", "\"value\":\"Wheat\""));
        var r = service.review(id, CALLER).review();

        assertThat(r.suggestedStatus()).isEqualTo(SuggestedStatus.NEEDS_REVIEW);
        assertThat(r.warnings()).anyMatch(w -> w.contains("cropType differs"));
    }

    @Test
    void recentReviewIsReusedWithoutCallingTheModel() {
        var existing = new AiReview(id, "fake-model", "property-review-v1", SuggestedStatus.READY, null, "[]", 1);
        when(repo.findFirstByPropertyIdOrderByCreatedAtDesc(id)).thenReturn(java.util.Optional.of(existing));
        var svc = new PropertyReviewService(propertiesMock, repo, new AiModelClient() {
            public String modelName() { return "x"; }
            public String complete(String s, String u) { throw new AssertionError("model must not be called"); }
        }, new ReviewPrompt(), new ReviewOutputValidator(mapper), mapper, Duration.ofMinutes(1));

        var run = svc.review(id, CALLER);

        assertThat(run.created()).isFalse();
        assertThat(run.review().id()).isEqualTo(existing.getId());
    }

    @Test
    void oldReviewIsNotReused() {
        var old = new AiReview(id, "fake-model", "property-review-v1", SuggestedStatus.READY, null, "[]", 1);
        org.springframework.test.util.ReflectionTestUtils.setField(old, "createdAt", Instant.now().minusSeconds(3600));
        when(repo.findFirstByPropertyIdOrderByCreatedAtDesc(id)).thenReturn(java.util.Optional.of(old));
        replies.add(VALID);
        var svc = new PropertyReviewService(propertiesMock, repo, serviceModel(), new ReviewPrompt(),
                new ReviewOutputValidator(mapper), mapper, Duration.ofMinutes(1));

        assertThat(svc.review(id, CALLER).created()).isTrue();
        assertThat(calls).isEqualTo(1);
    }

    @Test
    void emptySourceFieldsAreRejectedBySchema() {
        replies.add(VALID.replace("\"title\":\"INE 2025\"", "\"title\":\"\""));
        replies.add(VALID.replace("\"title\":\"INE 2025\"", "\"title\":\"\""));
        assertThat(service.review(id, CALLER).review().result()).isNull();
    }
}
