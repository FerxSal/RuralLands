package org.example.rurallands.property;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.AccessDeniedException;

class PropertyServiceTest {

    static final Caller LANDOWNER = new Caller("landowner-sub", true, false);
    static final Caller OFFICER = new Caller("officer-sub", false, true);
    static final Caller NO_ROLE = new Caller("nobody", false, false);

    private final PropertyRepository repository = mock(PropertyRepository.class);
    private final PropertyService service = new PropertyService(repository);

    private static CreatePropertyRequest request() {
        return new CreatePropertyRequest("  North field ", new BigDecimal("12.50"), 38.7, -9.1, "Olive", null);
    }

    private static Property property(String owner) {
        var point = new org.locationtech.jts.geom.GeometryFactory().createPoint(new org.locationtech.jts.geom.Coordinate(-9.1, 38.7));
        return new Property(owner, "Quinta", new BigDecimal("1"), point, "Olive", null);
    }

    @Test
    void createMapsLatLonToPointAndStartsAsSubmitted() {
        when(repository.save(any(Property.class))).thenAnswer(i -> i.getArgument(0));

        var response = service.create(request(), LANDOWNER);

        assertThat(response.title()).isEqualTo("North field");
        assertThat(response.latitude()).isEqualTo(38.7);
        assertThat(response.longitude()).isEqualTo(-9.1);
        assertThat(response.status()).isEqualTo(PropertyStatus.SUBMITTED);
    }

    @Test
    void createAssignsOwnerFromCallerSubject() {
        when(repository.save(any(Property.class))).thenAnswer(i -> i.getArgument(0));

        service.create(request(), LANDOWNER);

        var saved = ArgumentCaptor.forClass(Property.class);
        verify(repository).save(saved.capture());
        assertThat(saved.getValue().getOwnerId()).isEqualTo("landowner-sub");
    }

    @Test
    void officerAndRolelessCallersCannotCreate() {
        assertThatThrownBy(() -> service.create(request(), OFFICER)).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> service.create(request(), NO_ROLE)).isInstanceOf(AccessDeniedException.class);
        verify(repository, never()).save(any());
    }

    @Test
    void propertyRequiresAnOwner() {
        assertThatThrownBy(() -> property(null)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> property("  ")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void getThrowsWhenMissing() {
        var id = UUID.randomUUID();
        when(repository.findById(id)).thenReturn(Optional.empty());
        when(repository.findByIdAndOwnerId(id, "landowner-sub")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.get(id, OFFICER)).isInstanceOf(PropertyNotFoundException.class);
        assertThatThrownBy(() -> service.get(id, LANDOWNER)).isInstanceOf(PropertyNotFoundException.class);
    }

    @Test
    void landownerLookupIsScopedToTheirSubjectInTheQuery() {
        var id = UUID.randomUUID();
        when(repository.findByIdAndOwnerId(id, "landowner-sub")).thenReturn(Optional.of(property("landowner-sub")));

        assertThat(service.get(id, LANDOWNER).title()).isEqualTo("Quinta");
        verify(repository, never()).findById(any());
    }

    @Test
    void officerLookupIsUnscoped() {
        var id = UUID.randomUUID();
        when(repository.findById(id)).thenReturn(Optional.of(property("someone")));

        assertThat(service.get(id, OFFICER)).isNotNull();
        verify(repository, never()).findByIdAndOwnerId(any(), any());
    }

    @Test
    void landownerListUsesOwnerQueryAndOfficerListsAll() {
        var pageable = PageRequest.of(0, 5);
        when(repository.findByOwnerId("landowner-sub", pageable)).thenReturn(new PageImpl<>(List.of(property("landowner-sub"))));
        when(repository.findAll(pageable)).thenReturn(new PageImpl<>(List.of(property("a"), property("b"))));

        assertThat(service.list(pageable, LANDOWNER).getContent()).hasSize(1);
        verify(repository, never()).findAll(pageable);
        assertThat(service.list(pageable, OFFICER).getContent()).hasSize(2);
    }

    @Test
    void rolelessCallerCannotReadAnything() {
        assertThatThrownBy(() -> service.list(PageRequest.of(0, 5), NO_ROLE)).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> service.get(UUID.randomUUID(), NO_ROLE)).isInstanceOf(AccessDeniedException.class);
    }
}
