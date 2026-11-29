package org.example.rurallands.security;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * Identity-provider settings. Everything that differs between Keycloak (local) and Cognito (production)
 * is configuration here, not code. See docs/security.md.
 *
 * @param issuerUri         expected {@code iss}; its OIDC discovery document supplies the JWKS
 * @param allowedClientIds  accepted {@code client_id} values (Cognito access tokens carry no {@code aud})
 * @param rolesClaim        claim holding the user's groups/roles, e.g. {@code cognito:groups}
 * @param requiredTokenUse  required {@code token_use}, so ID tokens are rejected
 */
@Validated
@ConfigurationProperties("rurallands.security")
public record SecurityProperties(
        @NotBlank String issuerUri,
        @NotEmpty List<@NotBlank String> allowedClientIds,
        @DefaultValue("cognito:groups") String rolesClaim,
        @DefaultValue("access") String requiredTokenUse,
        @DefaultValue Cors cors) {

    /** @param allowedOrigins exact origins allowed to call the API from a browser (no wildcards) */
    public record Cors(@DefaultValue List<String> allowedOrigins) {
    }
}
