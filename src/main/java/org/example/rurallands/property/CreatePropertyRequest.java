package org.example.rurallands.property;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record CreatePropertyRequest(
        @NotBlank @Size(max = 200) String title,
        @NotNull @DecimalMin(value = "0.0", inclusive = false) @DecimalMax("1000000") BigDecimal areaHectares,
        @NotNull @DecimalMin("-90") @DecimalMax("90") Double latitude,
        @NotNull @DecimalMin("-180") @DecimalMax("180") Double longitude,
        @NotBlank @Size(max = 100) String cropType,
        @Size(max = 5000) String description) {
}
