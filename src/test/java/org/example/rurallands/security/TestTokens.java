package org.example.rurallands.security;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.function.Consumer;

/** Signs test JWTs with a throwaway RSA key. Defaults describe a valid Keycloak/Cognito-style access token. */
final class TestTokens {

    static final String ISSUER = "https://idp.test/realms/rurallands";
    static final String CLIENT_ID = "rurallands-spa";

    private final KeyPair keyPair = generate();

    RSAPublicKey publicKey() {
        return (RSAPublicKey) keyPair.getPublic();
    }

    /** A valid access token for {@code sub} with the given groups; {@code customizer} can break it. */
    String token(String sub, List<String> groups, Consumer<JWTClaimsSet.Builder> customizer) {
        return sign(keyPair, sub, groups, customizer);
    }

    String token(String sub, List<String> groups) {
        return token(sub, groups, c -> { });
    }

    /** Same shape but signed by a different key (a forged token). */
    String forged(String sub, List<String> groups) {
        return sign(generate(), sub, groups, c -> { });
    }

    private static String sign(KeyPair key, String sub, List<String> groups, Consumer<JWTClaimsSet.Builder> customizer) {
        var now = Instant.now();
        var claims = new JWTClaimsSet.Builder()
                .issuer(ISSUER)
                .subject(sub)
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plusSeconds(900)))
                .claim("client_id", CLIENT_ID)
                .claim("token_use", "access")
                .claim("cognito:groups", groups);
        customizer.accept(claims);
        try {
            var jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.RS256), claims.build());
            jwt.sign(new RSASSASigner((RSAPrivateKey) key.getPrivate()));
            return jwt.serialize();
        } catch (JOSEException e) {
            throw new IllegalStateException(e);
        }
    }

    private static KeyPair generate() {
        try {
            var gen = KeyPairGenerator.getInstance("RSA");
            gen.initialize(2048);
            return gen.generateKeyPair();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
