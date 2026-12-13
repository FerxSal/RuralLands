package org.example.rurallands.property;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

/** The editable facts of a property (the Overview and Location panels). Same rules as {@link CreatePropertyRequest}. */
public record UpdatePropertyRequest(
        @NotNull @DecimalMin(value = "0.0", inclusive = false) @DecimalMax("1000000") BigDecimal areaHectares,
        @NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
        @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude,
        @NotBlank @Size(max = 100) String cropType) {
}
