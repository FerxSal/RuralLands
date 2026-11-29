/** Shape shared by every environment file. Nothing here is secret: the SPA is a public OIDC client (PKCE, no client secret). */
export interface Environment {
  production: boolean;
  /** Base path of the Spring Boot API. Same-origin in every environment (dev proxy / production gateway). */
  apiBaseUrl: string;
  oidc: {
    /** Issuer URL of the identity provider (Keycloak realm locally, Cognito user pool in production). */
    authority: string;
    clientId: string;
    scope: string;
    /** Access-token claim that carries the user's groups. Used for UI hints only; the backend is authoritative. */
    rolesClaim: string;
  };
}
