package org.example.rurallands.security;

import java.util.List;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * Accepts only access tokens issued to one of our own clients. Signature, issuer and expiry are checked
 * by the default validators; this adds {@code token_use} (rejects ID tokens) and the {@code client_id} allowlist
 * (rejects tokens minted for other applications of the same issuer).
 */
final class AccessTokenValidator implements OAuth2TokenValidator<Jwt> {

    private static final int MAX_SUBJECT_LENGTH = 255; // property.owner_id

    private final List<String> allowedClientIds;
    private final String requiredTokenUse;

    AccessTokenValidator(List<String> allowedClientIds, String requiredTokenUse) {
        this.allowedClientIds = List.copyOf(allowedClientIds);
        this.requiredTokenUse = requiredTokenUse;
    }

    @Override
    public OAuth2TokenValidatorResult validate(Jwt jwt) {
        if (!requiredTokenUse.equals(jwt.getClaimAsString("token_use"))) {
            return failure("token_use must be '" + requiredTokenUse + "'");
        }
        var subject = jwt.getSubject();
        if (subject == null || subject.isBlank() || subject.length() > MAX_SUBJECT_LENGTH) {
            return failure("sub is missing or invalid"); // sub becomes the property owner id
        }
        var clientId = jwt.getClaimAsString("client_id");
        if (clientId == null || !allowedClientIds.contains(clientId)) {
            return failure("client_id is not allowed");
        }
        return OAuth2TokenValidatorResult.success();
    }

    private static OAuth2TokenValidatorResult failure(String description) {
        return OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", description, null));
    }
}
