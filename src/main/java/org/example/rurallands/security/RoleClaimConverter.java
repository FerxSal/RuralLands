package org.example.rurallands.security;

import java.util.Collection;
import java.util.List;
import java.util.Set;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;

/** Maps the groups claim to {@code ROLE_LANDOWNER} / {@code ROLE_OFFICER}. Unknown groups are ignored (exact match). */
final class RoleClaimConverter implements Converter<Jwt, Collection<GrantedAuthority>> {

    static final Set<String> KNOWN_ROLES = Set.of("LANDOWNER", "OFFICER");

    private final String claimName;

    RoleClaimConverter(String claimName) {
        this.claimName = claimName;
    }

    @Override
    public Collection<GrantedAuthority> convert(Jwt jwt) {
        List<String> groups = jwt.getClaimAsStringList(claimName);
        if (groups == null) {
            return List.of();
        }
        return groups.stream()
                .filter(KNOWN_ROLES::contains)
                .distinct()
                .<GrantedAuthority>map(role -> new SimpleGrantedAuthority("ROLE_" + role))
                .toList();
    }
}
