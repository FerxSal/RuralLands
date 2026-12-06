package org.example.rurallands.decision;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.example.rurallands.property.Caller;
import org.example.rurallands.property.Property;
import org.example.rurallands.property.PropertyAlreadyDecidedException;
import org.example.rurallands.property.PropertyNotFoundException;
import org.example.rurallands.property.PropertyRepository;
import org.example.rurallands.property.PropertyStatus;
import org.example.rurallands.review.AiReview;
import org.example.rurallands.review.AiReviewRepository;
import org.example.rurallands.review.SuggestedStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.springframework.security.access.AccessDeniedException;

class DecisionServiceTest {

    static final Caller OFFICER = new Caller("officer-sub", false, true);
    static final Caller LANDOWNER = new Caller("landowner-sub", true, false);
    static final Caller DUAL_ROLE = new Caller("alice-sub", true, true);

    final PropertyRepository properties = mock(PropertyRepository.class);
    final PropertyDecisionRepository decisions = mock(PropertyDecisionRepository.class);
    final AiReviewRepository aiReviews = mock(AiReviewRepository.class);
    final DecisionService service = new DecisionService(properties, decisions, aiReviews);
    final UUID id = UUID.randomUUID();

    @BeforeEach
    void saveReturnsArgument() {
        when(decisions.saveAndFlush(any())).thenAnswer(i -> i.getArgument(0));
        when(aiReviews.findFirstByPropertyIdOrderByCreatedAtDesc(any())).thenReturn(Optional.empty());
    }

    private static Property property(String owner) {
        var point = new GeometryFactory().createPoint(new Coordinate(-9.1, 38.7));
        return new Property(owner == null ? "legacy-placeholder" : owner, "Quinta", new BigDecimal("1"), point, "Olive", null);
    }

    private Property stubProperty(String owner) {
        var p = property(owner);
        when(properties.findByIdForUpdate(id)).thenReturn(Optional.of(p));
        return p;
    }

    @Test
    void approvalSetsStatusAndRecordsOfficerFromCaller() {
        var p = stubProperty("alice-sub");

        var r = service.decide(id, new DecisionRequest(DecisionType.APPROVED, null), OFFICER);

        assertThat(p.getStatus()).isEqualTo(PropertyStatus.APPROVED);
        assertThat(r.decision()).isEqualTo(DecisionType.APPROVED);
        assertThat(r.officerId()).isEqualTo("officer-sub");
        assertThat(r.comment()).isNull();
        assertThat(r.propertyId()).isEqualTo(id);
        assertThat(r.decidedAt()).isNotNull();
    }

    @Test
    void correctionRequestKeepsThePropertyOpenForALaterDecision() {
        var p = stubProperty("alice-sub");

        var r = service.decide(id, new DecisionRequest(DecisionType.CORRECTIONS_REQUESTED, "  Boundary photo is unclear  "), OFFICER);
        assertThat(p.getStatus()).isEqualTo(PropertyStatus.CORRECTIONS_REQUESTED);
        assertThat(r.comment()).isEqualTo("Boundary photo is unclear");

        service.decide(id, new DecisionRequest(DecisionType.APPROVED, null), OFFICER);
        assertThat(p.getStatus()).isEqualTo(PropertyStatus.APPROVED);
    }

    @Test
    void correctionRequestWithoutEvidenceIsInvalid() {
        var p = stubProperty("alice-sub");

        assertThatThrownBy(() -> service.decide(id, new DecisionRequest(DecisionType.CORRECTIONS_REQUESTED, "short"), OFFICER))
                .isInstanceOf(InvalidDecisionException.class);
        assertThat(p.getStatus()).isEqualTo(PropertyStatus.SUBMITTED);
    }

    @Test
    void rejectionStoresTrimmedComment() {
        var p = stubProperty("alice-sub");

        var r = service.decide(id, new DecisionRequest(DecisionType.REJECTED, "  Boundaries are unclear.  "), OFFICER);

        assertThat(p.getStatus()).isEqualTo(PropertyStatus.REJECTED);
        assertThat(r.comment()).isEqualTo("Boundaries are unclear.");
    }

    @Test
    void rejectionWithoutProperCommentIsInvalidAndChangesNothing() {
        var p = stubProperty("alice-sub");

        for (var comment : new String[] {null, "", "   ", "too short"}) {
            assertThatThrownBy(() -> service.decide(id, new DecisionRequest(DecisionType.REJECTED, comment), OFFICER))
                    .isInstanceOf(InvalidDecisionException.class);
        }
        assertThat(p.getStatus()).isEqualTo(PropertyStatus.SUBMITTED);
        verify(decisions, never()).saveAndFlush(any());
    }

    @Test
    void overlongCommentIsInvalid() {
        assertThatThrownBy(() -> service.decide(id, new DecisionRequest(DecisionType.APPROVED, "x".repeat(2001)), OFFICER))
                .isInstanceOf(InvalidDecisionException.class);
        assertThatThrownBy(() -> service.decide(id, new DecisionRequest(null, "x"), OFFICER))
                .isInstanceOf(InvalidDecisionException.class);
    }

    @Test
    void landownerOnlyCallerIsRefusedBeforeAnythingIsLoaded() {
        assertThatThrownBy(() -> service.decide(id, new DecisionRequest(DecisionType.APPROVED, null), LANDOWNER))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> service.history(id, LANDOWNER)).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(properties, decisions, aiReviews);
    }

    @Test
    void officerCannotDecideAPropertyTheyOwn() {
        var p = stubProperty("officer-sub");

        assertThatThrownBy(() -> service.decide(id, new DecisionRequest(DecisionType.APPROVED, null), OFFICER))
                .isInstanceOf(AccessDeniedException.class);
        assertThat(p.getStatus()).isEqualTo(PropertyStatus.SUBMITTED);
        verify(decisions, never()).saveAndFlush(any());
    }

    @Test
    void dualRoleUserCannotDecideTheirOwnProperty() {
        var p = stubProperty("alice-sub");

        assertThatThrownBy(() -> service.decide(id, new DecisionRequest(DecisionType.APPROVED, null), DUAL_ROLE))
                .isInstanceOf(AccessDeniedException.class);
        assertThat(p.getStatus()).isEqualTo(PropertyStatus.SUBMITTED);
    }

    @Test
    void dualRoleUserCanDecideSomeoneElsesProperty() {
        stubProperty("bob-sub");

        assertThat(service.decide(id, new DecisionRequest(DecisionType.APPROVED, null), DUAL_ROLE).officerId())
                .isEqualTo("alice-sub");
    }

    @Test
    void missingPropertyIs404() {
        when(properties.findByIdForUpdate(id)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.decide(id, new DecisionRequest(DecisionType.APPROVED, null), OFFICER))
                .isInstanceOf(PropertyNotFoundException.class);
        when(properties.existsById(id)).thenReturn(false);
        assertThatThrownBy(() -> service.history(id, OFFICER)).isInstanceOf(PropertyNotFoundException.class);
    }

    @Test
    void decidedPropertyCannotBeDecidedAgain() {
        var p = stubProperty("alice-sub");
        service.decide(id, new DecisionRequest(DecisionType.APPROVED, null), OFFICER);

        assertThatThrownBy(() -> service.decide(id, new DecisionRequest(DecisionType.REJECTED, "Changed my mind now"), OFFICER))
                .isInstanceOf(PropertyAlreadyDecidedException.class);
        assertThat(p.getStatus()).isEqualTo(PropertyStatus.APPROVED);
        verify(decisions).saveAndFlush(any()); // only the first
    }

    @Test
    void aiSnapshotIsRecordedWhenAReviewExists() {
        stubProperty("alice-sub");
        var review = mock(AiReview.class);
        var reviewId = UUID.randomUUID();
        when(review.getId()).thenReturn(reviewId);
        when(review.getSuggestedStatus()).thenReturn(SuggestedStatus.REJECT);
        when(aiReviews.findFirstByPropertyIdOrderByCreatedAtDesc(id)).thenReturn(Optional.of(review));

        // The officer disagrees with the AI and needs no comment for it.
        var r = service.decide(id, new DecisionRequest(DecisionType.APPROVED, null), OFFICER);

        assertThat(r.aiReviewId()).isEqualTo(reviewId);
        assertThat(r.aiSuggestedStatus()).isEqualTo(SuggestedStatus.REJECT);
    }

    @Test
    void decisionDoesNotRequireAnAiReview() {
        stubProperty("alice-sub");

        var r = service.decide(id, new DecisionRequest(DecisionType.APPROVED, null), OFFICER);

        assertThat(r.aiReviewId()).isNull();
        assertThat(r.aiSuggestedStatus()).isNull();
    }

    @Test
    void legacyPropertyWithoutOwnerCanBeDecidedByAnyOfficer() throws Exception {
        // Property enforces an owner on creation, so simulate a legacy row loaded from the database.
        var legacy = property("x");
        var field = Property.class.getDeclaredField("ownerId");
        field.setAccessible(true);
        field.set(legacy, null);
        when(properties.findByIdForUpdate(id)).thenReturn(Optional.of(legacy));

        service.decide(id, new DecisionRequest(DecisionType.APPROVED, null), OFFICER);

        assertThat(legacy.getStatus()).isEqualTo(PropertyStatus.APPROVED);
    }

    @Test
    void historyIsMappedNewestFirst() {
        when(properties.existsById(id)).thenReturn(true);
        var d = new PropertyDecision(id, DecisionType.APPROVED, "officer-sub", null, null, null);
        when(decisions.findByPropertyIdOrderByDecidedAtDesc(id)).thenReturn(List.of(d));

        var history = service.history(id, OFFICER);

        assertThat(history).hasSize(1);
        assertThat(history.get(0).officerId()).isEqualTo("officer-sub");
    }

    @Test
    void decisionHistoryIsNotDeletableThroughTheRepository() {
        assertThat(org.springframework.data.repository.CrudRepository.class.isAssignableFrom(PropertyDecisionRepository.class)).isFalse();
        assertThat(PropertyDecisionRepository.class.getMethods()).extracting(m -> m.getName())
                .noneMatch(n -> n.startsWith("delete") || n.startsWith("remove"));
        assertThat(PropertyDecision.class.isAnnotationPresent(org.hibernate.annotations.Immutable.class)).isTrue();
    }
}
