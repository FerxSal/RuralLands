package org.example.rurallands.security;

import java.time.Duration;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtDecoders;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.SupplierJwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

/**
 * Stateless OAuth2 resource server: the API only accepts JWT access tokens in the Authorization header.
 * Passwords, sessions and login pages do not exist in this application (see docs/security.md).
 */
@Configuration
@EnableWebSecurity
@EnableConfigurationProperties(SecurityProperties.class)
class SecurityConfig {

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, SecurityProperties props,
                                            JwtAuthenticationConverter jwtAuthenticationConverter,
                                            CorsConfigurationSource corsConfigurationSource) throws Exception {
        var problemHandler = new ProblemDetailSecurityHandler();
        http
                .cors(cors -> cors.configurationSource(corsConfigurationSource))
                // CSRF protects cookie/Basic-authenticated browsers. This API has neither (stateless, Bearer header only,
                // no cookie token resolution), so a forged cross-site request carries no credentials. See docs/security.md 2.5.
                .csrf(csrf -> csrf.disable())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .httpBasic(basic -> basic.disable())
                .formLogin(form -> form.disable())
                .logout(logout -> logout.disable())
                .requestCache(cache -> cache.disable())
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.GET, "/actuator/health", "/actuator/health/**").permitAll()
                        .requestMatchers("/actuator/**").denyAll()
                        // Registering is landowner-only; officers review and decide, they do not register.
                        .requestMatchers(HttpMethod.POST, "/api/properties").hasRole("LANDOWNER")
                        // Editing is landowner-only too; the service also checks the caller owns the property.
                        .requestMatchers(HttpMethod.PUT, "/api/properties/*").hasRole("LANDOWNER")
                        // AI reviews are a briefing for the registry officer: officers only.
                        .requestMatchers("/api/properties/*/reviews", "/api/properties/*/reviews/**").hasRole("OFFICER")
                        // Decisions are made by registry officers only (conflict of interest is checked in the service).
                        .requestMatchers("/api/properties/*/decisions", "/api/properties/*/decisions/**").hasRole("OFFICER")
                        // Any authenticated user must hold a known role. Per-endpoint role and ownership rules follow
                        // in later steps (docs/security.md 2.3).
                        .requestMatchers("/api/**").hasAnyRole("LANDOWNER", "OFFICER")
                        .anyRequest().authenticated())
                .exceptionHandling(e -> e
                        .authenticationEntryPoint(problemHandler)
                        .accessDeniedHandler(problemHandler))
                .oauth2ResourceServer(oauth -> oauth
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter))
                        .authenticationEntryPoint(problemHandler)
                        .accessDeniedHandler(problemHandler));
        return http.build();
    }

    /**
     * Validates signature (keys fetched from the issuer's JWKS), issuer, expiry, token_use and client_id.
     * Lazy: the issuer is only contacted on the first token, so the app starts even if the IdP is down.
     */
    @Bean
    JwtDecoder jwtDecoder(SecurityProperties props) {
        return new SupplierJwtDecoder(() -> {
            var decoder = (NimbusJwtDecoder) JwtDecoders.fromIssuerLocation(props.issuerUri());
            decoder.setJwtValidator(accessTokenValidator(props));
            return decoder;
        });
    }

    static DelegatingOAuth2TokenValidator<Jwt> accessTokenValidator(
            SecurityProperties props) {
        return new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefaultWithIssuer(props.issuerUri()),
                new AccessTokenValidator(props.allowedClientIds(), props.requiredTokenUse()));
    }

    @Bean
    JwtAuthenticationConverter jwtAuthenticationConverter(SecurityProperties props) {
        var converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(new RoleClaimConverter(props.rolesClaim()));
        return converter;
    }

    /** Exact-origin allowlist, no credentials (we use no cookies). Preflights are answered before authentication. */
    @Bean
    CorsConfigurationSource corsConfigurationSource(SecurityProperties props) {
        var cors = new CorsConfiguration();
        cors.setAllowedOrigins(props.cors().allowedOrigins());
        cors.setAllowedMethods(List.of("GET", "POST", "PUT", "OPTIONS"));
        cors.setAllowedHeaders(List.of("Authorization", "Content-Type"));
        cors.setAllowCredentials(false);
        cors.setMaxAge(Duration.ofHours(1));
        var source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", cors);
        return source;
    }
}
