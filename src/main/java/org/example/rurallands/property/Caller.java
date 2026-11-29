package org.example.rurallands.property;

import org.springframework.security.authentication.InsufficientAuthenticationException;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

/**
 * Who is calling, taken only from the validated JWT (never from request data): the OIDC subject and the roles
 * the backend mapped from the token. Services take this explicitly so ownership cannot be skipped by accident.
 */
public record Caller(String subject, boolean landowner, boolean officer) {

    static final int MAX_SUBJECT_LENGTH = 255; // matches property.owner_id

    public static Caller from(Authentication authentication) {
        if (!(authentication instanceof JwtAuthenticationToken jwtAuth) || !authentication.isAuthenticated()) {
            throw new InsufficientAuthenticationException("A JWT access token is required.");
        }
        var subject = jwtAuth.getToken().getSubject();
        if (subject == null || subject.isBlank() || subject.length() > MAX_SUBJECT_LENGTH) {
            throw new InsufficientAuthenticationException("The access token has no valid subject.");
        }
        var roles = authentication.getAuthorities().stream().map(a -> a.getAuthority()).toList();
        return new Caller(subject, roles.contains("ROLE_LANDOWNER"), roles.contains("ROLE_OFFICER"));
    }
}
