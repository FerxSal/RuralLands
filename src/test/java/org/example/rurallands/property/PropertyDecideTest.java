package org.example.rurallands.property;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;

class PropertyDecideTest {

    private static Property submitted() {
        var point = new GeometryFactory().createPoint(new Coordinate(-9.1, 38.7));
        return new Property("owner", "Quinta", new BigDecimal("1"), point, "Olive", null);
    }

    @ParameterizedTest
    @EnumSource(value = PropertyStatus.class, names = {"APPROVED", "REJECTED"})
    void submittedCanBeApprovedOrRejected(PropertyStatus outcome) throws Exception {
        var property = submitted();
        var before = property.getUpdatedAt();
        Thread.sleep(2);

        property.decide(outcome);

        assertThat(property.getStatus()).isEqualTo(outcome);
        assertThat(property.getUpdatedAt()).isAfter(before);
    }

    @ParameterizedTest
    @EnumSource(value = PropertyStatus.class, names = {"APPROVED", "REJECTED"})
    void decisionsAreTerminal(PropertyStatus first) {
        var property = submitted();
        property.decide(first);

        for (var again : PropertyStatus.values()) {
            if (again == PropertyStatus.SUBMITTED) {
                continue;
            }
            assertThatThrownBy(() -> property.decide(again)).isInstanceOf(PropertyAlreadyDecidedException.class);
        }
        assertThat(property.getStatus()).isEqualTo(first);
    }

    @Test
    void submittedIsNotADecision() {
        var property = submitted();

        assertThatThrownBy(() -> property.decide(PropertyStatus.SUBMITTED)).isInstanceOf(IllegalArgumentException.class);
        assertThat(property.getStatus()).isEqualTo(PropertyStatus.SUBMITTED);
    }
}
