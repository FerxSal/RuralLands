# RuralLands security

Part 1 is the audit of the **current** backend (2026-11-29). Part 2 is the **approved target architecture**
(not implemented yet).

# Part 1: Current state (audit)

Audited 2026-11-29 against the code in `src/` and a locally running backend (`./mvnw spring-boot:run`,
Postgres from `docker-compose.yml`). Backend files were not modified.

## Summary

**The backend has no security configuration of its own.** There is no `SecurityFilterChain`, no
`UserDetailsService`, no `JwtDecoder`, no CORS config, and no auth properties in `application.yml`.
`pom.xml` pulls in `spring-boot-starter-security` and `spring-boot-starter-security-oauth2-resource-server`,
so Spring Boot's **defaults** apply. As a result, **no client can authenticate today**.

## Findings

| Item | Finding | How established |
|---|---|---|
| Config classes | None. Only `AiModelConfig` exists under `config`-like names; `grep` for security/jwt/cors/csrf/role/issuer in `src/main` finds nothing. | Code search |
| Authentication mechanism | Spring Boot default chain: all requests authenticated, **HTTP Basic + form login** enabled. Unauthenticated calls return `401` with `WWW-Authenticate: Basic realm="Realm"` and a `JSESSIONID` cookie. | Tested |
| JWT / OAuth2 | Resource-server starter is on the classpath but **not configured**: no `spring.security.oauth2.resourceserver.jwt.*` property, no `JwtDecoder` bean. `Authorization: Bearer <token>` is **not honoured**: a bearer request returns the same `401 … Basic` challenge. No issuer, audience or JWKS is defined. | Tested + code search |
| Auth endpoints | None of our own. Only Spring's default `GET /login` (HTML form, 200) and `POST /login` (form post). No token endpoint, no `/api/auth/*`, no `/logout` customisation. | Tested |
| Users | **No user exists.** No `UserDetailsService`, no seed data, no Flyway migration for users (`V1`–`V4` cover extensions, property, ai_review). No `spring.security.user.*` property. The default generated user/password was **not logged** at startup (the resource-server starter makes the auto-configuration back off). Basic with arbitrary credentials returns `401`. | Tested (startup log, bad credentials) |
| Roles / authorities | None defined or mapped. No `@PreAuthorize`, no `hasRole`, no `@EnableMethodSecurity`. Landowner vs Registry Officer is **not modelled**. | Code search |
| Public endpoints | Only `GET /actuator/health` (200, body shows liveness/readiness groups only). Everything else is `401`, including `/api/**`, `/actuator/info` and `/error`. `GET /login` is the default login page. | Tested |
| CSRF | **Enabled** (Spring default; the login page embeds a `_csrf` token). Our endpoints are not exempted, and tests use `.with(csrf())`. Every state-changing call (`POST /api/properties`, `POST /api/properties/{id}/reviews`) would need a CSRF token. This could not be exercised end-to-end because no valid credentials exist. It is inferred from Spring defaults and the existing tests. | Partly tested |
| CORS | **Not configured.** A preflight `OPTIONS` from `Origin: http://localhost:4200` returns `200` with **no** `Access-Control-Allow-*` headers, so a browser would block cross-origin calls. | Tested |
| Sessions | Default: server-side session via `JSESSIONID` cookie (stateful). | Tested (cookie set) |
| Security tests | Controller tests use `@WithMockUser`/`user("owner")` + `csrf()`; no test covers real authentication, roles, or CORS. | Code search |

## Conclusion of the audit

No client can authenticate with the backend today: Bearer tokens are ignored, no user exists, CORS is unset
and CSRF would block `POST`s. Part 2 defines how that changes.

---

# Part 2: Target architecture (decided, not yet implemented)

## 2.1 Decision

| Concern | Decision |
|---|---|
| Protocol | OIDC / OAuth 2.0 |
| SPA flow | Authorization Code + **PKCE**, public client (no client secret) |
| API | Spring Security **OAuth2 Resource Server**, validates JWT access tokens, stateless |
| Roles | `LANDOWNER`, `OFFICER` |
| Production IdP | Amazon Cognito (user pool, managed login) |
| Local IdP | Keycloak in Docker |
| Authority | Backend authorization is authoritative. Angular guards and menus are UI hints only. |
| Passwords | Never handled by Spring Boot or Angular. Only the IdP sees them. |

```
Angular SPA ──(1) redirect, code+PKCE──▶ IdP (Keycloak / Cognito)
     ◀──(2) code ── (3) code+verifier ──▶ token endpoint ── access token (JWT)
     │
     └─(4) GET/POST /api/...  Authorization: Bearer <access_token>
              ▼
        Spring Boot: verify signature (JWKS) + iss + exp + client_id → map roles → authorise → controller
```

### Trade-offs

- **+** No credential storage or password reset flows to build or secure. MFA, lockout and federation come from the IdP.
  Stateless API scales horizontally and needs no CSRF machinery. The same code runs against Keycloak and Cognito.
- **+** Cognito fits the AWS target. Keycloak gives dev/prod parity of protocol without AWS access.
- **−** Two IdPs mean two configurations to keep aligned (claim names, token shape). Mitigated by normalising
  claims (2.2) and an integration test against Keycloak.
- **−** Access tokens in a SPA are exposed to XSS. Mitigation: keep tokens in memory only, strict CSP,
  short access-token lifetime, no `localStorage`. A BFF would avoid this but is more infrastructure; revisit if
  threat model demands.
- **−** JWTs cannot be revoked before expiry. Mitigation: short lifetimes (5–15 min) and refresh via the IdP.
  Role changes apply at the next token.
- **−** Cognito access tokens carry **no `aud` claim** (they have `client_id`), and Keycloak's differ, so audience
  validation is done on `client_id` (below).

## 2.2 JWT claim mapping

Backend validates, for every request: signature (issuer JWKS), `iss` equals configured issuer, `exp`/`nbf`,
and `client_id` ∈ configured allowed client IDs (rejects tokens minted for other apps; for Cognito also
`token_use == "access"`). ID tokens are never accepted by the API.

| Meaning | Claim | Cognito | Keycloak (dev) |
|---|---|---|---|
| User identity / ownership key | `sub` | native | native |
| Roles | `cognito:groups` (string array) | native in access token for user-pool groups | realm roles exposed via a mapper whose **token claim name is `cognito:groups`**, so backend code is identical |
| App audience | `client_id` | native | hardcoded-claim mapper on the client scope |
| Token type | `token_use` = `access` | native | hardcoded-claim mapper |

Mapping rule (a `JwtAuthenticationConverter`): each entry of the roles claim that equals `LANDOWNER` or `OFFICER`
becomes authority `ROLE_LANDOWNER` / `ROLE_OFFICER`. Everything else is ignored, case-sensitive.
A user with neither role is authenticated but authorised for nothing (`403`). The claim name is a property
(`rurallands.security.roles-claim`, default `cognito:groups`) so it can change without code changes.
A user holding both roles is allowed, and the matrix treats `OFFICER` as the superset for reads. An owner
cannot decide their own property: the decision rule must also check owner ≠ caller (see 2.3).

## 2.3 API authorization matrix

Ownership: a property gets `owner_id = jwt.sub` **on the server** at creation. The request body can never set it.
Non-owners get **404** (not 403) for properties they may not see, to avoid revealing which IDs exist.

| Endpoint | Anonymous | LANDOWNER | OFFICER |
|---|---|---|---|
| `GET /actuator/health` (liveness/readiness only) | ✅ | ✅ | ✅ |
| other `/actuator/**` | 401 | 403 | 403 (not exposed; revisit with an ops role) |
| `POST /api/properties` | 401 | ✅ owner = caller | 403 (officers don't register) |
| `GET /api/properties` | 401 | ✅ **own only** (server-side filter) | ✅ all |
| `GET /api/properties/{id}` | 401 | ✅ own, else 404 | ✅ any |
| `POST /api/properties/{id}/reviews` (runs the AI, costs money) | 401 | 403 | ✅ |
| `GET /api/properties/{id}/reviews/latest` | 401 | 403 | ✅ |
| *(future)* `POST /api/properties/{id}/decision` | 401 | 403 | ✅ and caller ≠ owner |

Open point for you: should a landowner see the AI review of their own property (flags, warnings)? Proposed default
is **no**, since the AI output is a briefing for the reviewer. It is one rule to change.

Enforcement in two layers: URL rules in the `SecurityFilterChain` for roles, and ownership checks in the service/repository
layer (queries filtered by owner, not post-filtered in memory). Method security (`@EnableMethodSecurity`) is
optional for the future decision endpoint.

Error behaviour: `401` and `403` are returned as `ProblemDetail` JSON with `WWW-Authenticate: Bearer`
(not the Basic challenge), so the Angular error interceptor handles them uniformly.

## 2.4 Public health vs protected API

`/actuator/health` (and `/health/liveness`, `/health/readiness`) is public, with `show-details: never`, so load balancers
and ECS/ALB checks work without a token. Nothing else is public. The default `/login`, form login and HTTP Basic
are turned off, so there is a single way in. `OPTIONS` preflights are answered by the CORS filter before authentication.

## 2.5 CSRF

CSRF attacks need the browser to attach credentials automatically (cookies, Basic). This API uses neither:
`sessionCreationPolicy(STATELESS)`, no `JSESSIONID`, the token only in the `Authorization` header which a
cross-site form or image cannot set. So CSRF protection is **disabled for this API** (`csrf.disable()`),
and that is safe only while all of these hold, and a test should pin them:
1. HTTP Basic and form login are off, so there is no session or cookie authentication.
2. The resource server reads the token from the header only (no cookie/query-parameter bearer token).
3. CORS allows only listed origins, with `allowCredentials=false`.
If cookie-based auth (e.g. a BFF) is ever introduced, CSRF must be re-enabled.

## 2.6 CORS

Dev: Angular's proxy (`frontend/proxy.conf.json`) makes calls same-origin, so no CORS. For other setups the backend
gets a `CorsConfigurationSource` bean from `rurallands.cors.allowed-origins` (exact origins, no wildcard), methods
`GET,POST,OPTIONS` (extend as endpoints are added), headers `Authorization, Content-Type`, no credentials. Prod: serve SPA and
API behind one CloudFront/ALB origin (preferred, so no CORS) or list the SPA origin.

## 2.7 Local Keycloak (proposal)

Latest stable at time of writing: Keycloak **26.8.2** (check again and pin when implementing).
Add to `docker-compose.yml` (dev only; **no credentials in git**; values come from a git-ignored `.env`,
with a committed `.env.example` listing the variable names only):

```yaml
  keycloak:
    image: quay.io/keycloak/keycloak:26.8.2
    command: ["start-dev", "--import-realm"]
    environment:
      KC_BOOTSTRAP_ADMIN_USERNAME: ${KC_ADMIN_USER:?set in .env}
      KC_BOOTSTRAP_ADMIN_PASSWORD: ${KC_ADMIN_PASSWORD:?set in .env}
      KC_DEV_LANDOWNER_PASSWORD: ${KC_DEV_LANDOWNER_PASSWORD:?set in .env}
      KC_DEV_OFFICER_PASSWORD: ${KC_DEV_OFFICER_PASSWORD:?set in .env}
      KC_HTTP_PORT: 8081
    ports: ["8081:8081"]
    volumes:
      - ./docker/keycloak/rurallands-realm.json:/opt/keycloak/data/import/rurallands-realm.json:ro
      - kcdata:/opt/keycloak/data
```

`docker/keycloak/rurallands-realm.json` (committed, contains no secrets: dev user passwords use Keycloak's
`${KC_DEV_*_PASSWORD}` environment substitution):
- Realm `rurallands`; `sslRequired: external`; self-registration off.
- Client `rurallands-spa`: `publicClient: true`, standard flow only (implicit and direct-grant off), PKCE `S256` required,
  redirect URIs `http://localhost:4200/*`, web origins `http://localhost:4200`, short access-token lifespan.
- Realm roles `LANDOWNER`, `OFFICER`; users `landowner@example.test`, `officer@example.test` with those roles.
- Protocol mappers on the client: realm roles → claim `cognito:groups` (multivalued, access token), hardcoded
  `client_id=rurallands-spa`, hardcoded `token_use=access`.

Backend config via env (names only): `OIDC_ISSUER_URI=http://localhost:8081/realms/rurallands`,
`OIDC_ALLOWED_CLIENT_IDS=rurallands-spa`, `CORS_ALLOWED_ORIGINS=`. Spring resolves the JWKS lazily on the first request, so the
backend still starts if Keycloak is down. If the backend later runs in Docker, set Keycloak's hostname so `iss`
is identical for browser and backend. Keycloak's own dev data store is the volume above, separate from the app DB.

## 2.8 Cognito (production) configuration

- **User pool** with managed login domain; app client **public** (no secret), Authorization-code grant only, PKCE,
  scopes `openid email`, callback `https://<app-domain>/auth/callback`, sign-out `https://<app-domain>/`.
- **Groups** `LANDOWNER`, `OFFICER` → they appear as `cognito:groups` in access tokens.
  Self-sign-up users are added to `LANDOWNER` by a post-confirmation Lambda (grants the lowest role only).
  **`OFFICER` is assigned only by an administrator** (console/IaC/admin API). Require MFA for officers.
- Backend env: `OIDC_ISSUER_URI=https://cognito-idp.<region>.amazonaws.com/<userPoolId>`,
  `OIDC_ALLOWED_CLIENT_IDS=<appClientId>`. These are identifiers, not secrets. Store them in
  Secrets Manager/SSM parameters with the rest of the prod config anyway. No client secret exists.
- Token lifetimes: access 15 min or less, refresh token with a bounded lifetime.
- Define the pool in IaC (CDK or CloudFormation) so dev/staging/prod are identical.
- Migration from Keycloak is a configuration change only: issuer, client ID, and the SPA's OIDC authority and client ID per
  environment (`environment*.ts`). No code differs, because both emit `sub`, `cognito:groups`, `client_id`.
  Users are not migrated (dev data is disposable).

## 2.9 Backend changes required (no code written yet)

1. **Security config** (`config/SecurityConfig`): one `SecurityFilterChain` as in 2.3-2.5: stateless, `oauth2ResourceServer(jwt)`,
   CSRF off, formLogin/httpBasic off, URL rules, JSON `AuthenticationEntryPoint` / `AccessDeniedHandler` returning `ProblemDetail`.
2. **JWT validation:** `application.yml` `spring.security.oauth2.resourceserver.jwt.issuer-uri: ${OIDC_ISSUER_URI}`
   plus a `DelegatingOAuth2TokenValidator` adding the `client_id` / `token_use` check.
3. **Role mapping:** `JwtAuthenticationConverter` per 2.2, with the claim name in a `@ConfigurationProperties` class.
4. **Ownership:** Flyway `V5__property_owner.sql` adding `owner_id varchar(...)` (+ index); existing rows get `NULL`
   (visible to officers only; none are in prod). `Property` gets the field; `PropertyService.create` takes the caller's
   `sub`; `PropertyRepository` gets owner-filtered queries; non-owner single reads throw `PropertyNotFoundException` (404).
   `PropertyResponse` need not expose `ownerId`.
5. **CORS** bean (2.6) and `management.endpoint.health.show-details: never`.
6. **Tests:** replace `@WithMockUser` with `jwt()` post-processors carrying roles. Add tests for: 401 anonymous, 403 wrong role, owner vs
   non-owner 404, health public, no Basic challenge, no CSRF requirement, bad issuer / bad `client_id` rejected.
   Optional later: a Testcontainers Keycloak IT.
7. **Docs/config:** compose service + realm file + `.env.example`; update `api-contract.md` with the matrix.
8. A future officer decision endpoint (with caller ≠ owner), required by the frontend CLAUDE.md, as a separate feature.

## 2.10 Frontend (future, after backend lands)

Use a maintained OIDC library rather than hand-rolling PKCE (candidates: `angular-oauth2-oidc`, `angular-auth-oidc-client`;
check Angular 22 compatibility and pin before adding). Pieces: OIDC config from `environment*.ts` (authority, client ID, redirect URIs;
no secrets), a Bearer interceptor limited to `/api`, an auth service exposing user + roles from the access token,
`canActivate` role guards, role-aware sidebar, 401 → re-login, 403 → forbidden page. Tokens in memory only.

## 2.11 Implementation plan (small commits, wait for approval)

1. Docs: this file + `api-contract.md` (this change).
2. Infra: Keycloak compose service, realm file, `.env.example` → verify a token can be obtained manually via the code flow.
3. Backend: resource-server config, converter, validators, ProblemDetail 401/403, CORS, health (+ tests).
4. Backend: ownership migration and owner-scoped queries (+ tests).
5. Backend: lock down review endpoints to `OFFICER` (+ tests).
6. Frontend: OIDC login, interceptor, guards, role-aware navigation (+ tests).
7. Later: officer decision endpoint; Cognito IaC and deploy config.

## 2.12 Open questions

1. May landowners see the AI review of their own property? (default no)
2. Can one user hold both roles? (default allowed, but never decides own property)
3. Should officers see properties with no owner (legacy rows) only? (default yes)
4. SPA and API same origin in production (CloudFront/ALB)? (default yes, so no prod CORS)
5. Keycloak and compose default ports (8081 for Keycloak) acceptable?

---

# Implementation status

## Step 3: resource-server configuration (done)

Package `org.example.rurallands.security`:
`SecurityConfig` (stateless chain, lazy `JwtDecoder`, role converter, CORS), `SecurityProperties`
(`rurallands.security.*`, env `OIDC_ISSUER_URI`, `OIDC_ALLOWED_CLIENT_IDS`, `OIDC_ROLES_CLAIM`, `CORS_ALLOWED_ORIGINS`),
`AccessTokenValidator` (`token_use` + `client_id`), `RoleClaimConverter`, `ProblemDetailSecurityHandler` (401/403).
Switching Keycloak → Cognito is configuration only. Defaults target local Keycloak and the Angular dev origin.

**Remaining gaps after step 3 (see step 4 below for what changed):**
- Per-endpoint roles for the review endpoints (`OFFICER` only) are step 5.
- The `WWW-Authenticate` header carries the standard RFC 6750 error text (e.g. which check failed); the body is generic.
- Role changes only take effect when the access token is renewed (≤15 min).
- Production CORS: set `CORS_ALLOWED_ORIGINS` explicitly (or leave empty when same-origin); the default is the dev origin.
- No audit logging of authentication failures yet.

## Step 4: property ownership (done)

- **Schema:** `V5__property_owner.sql` adds nullable `property.owner_id VARCHAR(255)` (no default, no backfill), a
  not-blank `CHECK` (NULL allowed) and `idx_property_owner_id`. Adding a nullable column without default is a
  catalog-only change in PostgreSQL (no table rewrite); creating the index briefly blocks writes to `property`.
- **Owner source:** `Caller.from(Authentication)` reads the JWT `sub` from the validated `JwtAuthenticationToken`
  only (non-JWT principals, or a blank/over-255-char subject, are rejected with 401). `AccessTokenValidator` also rejects
  tokens whose `sub` is missing/blank/too long. Request bodies cannot set the owner: `ownerId` (any spelling) in JSON is
  ignored, and `PropertyResponse` does not expose `owner_id`.
- **Rules:** `POST /api/properties` requires `ROLE_LANDOWNER` at the URL layer **and** in `PropertyService.create`
  (officers get 403). Landowner list/read go through owner-scoped SQL (`findByOwnerId`, `findByIdAndOwnerId`); officers use
  unscoped queries. Non-owner and legacy reads are the same 404 as a missing id.
- **No alternate path:** `PropertyService` methods take a `Caller`; the only other user of property reads,
  `PropertyReviewService`, now goes through `PropertyService.get(id, caller)`. A landowner therefore cannot run or read
  an AI review of a property they do not own (404). Review *visibility* policy is otherwise unchanged (see gaps).
- A user holding both roles is treated as an officer for reads (superset) and may register as a landowner.

### Legacy properties
Rows created before V5 keep `owner_id = NULL`. They are visible to officers only, 404 for every landowner, and are
never auto-assigned. There is deliberately no ownership transfer feature. Assigning an owner to a legacy row is a manual
operation (SQL by an operator) until a decision is made.

### Remaining gaps
- Reviews were still open to landowners for their own properties at the end of step 4; fixed in step 5 below.
- Officers can read all properties and, until the decision endpoint exists, there is no workflow that changes `status`.
- Ownership is by `sub`; a user re-created in the identity provider gets a new `sub` and loses access to old properties.
- The migration was not applied to the development database by this work (see the step report); it is applied by Flyway
  the next time the backend starts against it.

## Step 5: review endpoints are officer-only (done)

`/api/properties/*/reviews` and `/api/properties/*/reviews/**` require `ROLE_OFFICER` in the `SecurityFilterChain`
(landowners get 403, anonymous 401), and `PropertyReviewService` refuses non-officer callers again as defence in depth.
This matches the matrix in 2.3: the AI output is a briefing for the human reviewer. Officers can review any property,
including legacy ones. A landowner seeing AI feedback on their own property remains a possible future product decision.

Still open at the end of step 5: the officer decision endpoint; audit logging of authentication failures; frontend OIDC.

## Step 6: officer decisions (done)

- **Authorization:** `/api/properties/*/decisions` requires `ROLE_OFFICER` in `SecurityConfig` (landowner 403, anonymous 401)
  and `DecisionService` refuses non-officers again. The officer recorded is always the validated token `sub`
  (`Caller`); `officerId`/`ownerId` in a request body are ignored.
- **Conflict of interest:** inside the transaction, `property.owner_id == caller.sub` → 403. It compares subjects, so
  a user holding both `LANDOWNER` and `OFFICER` cannot decide their own property. Legacy rows (`owner_id` NULL) can be decided
  by any officer. Known limit: one person with two accounts (two `sub`s) is not detectable.
- **Integrity:** the property row is loaded `SELECT … FOR UPDATE` (`PESSIMISTIC_WRITE`), the status transition
  (`Property.decide`, `SUBMITTED → APPROVED|REJECTED` only, terminal) and the history insert share one transaction, and
  `UNIQUE(property_id)` on `property_decision` is the database backstop. Concurrent decisions: one 201, the rest 409.
- **Audit trail** (`V6__property_decision.sql`): `property_decision` stores property, decision, officer `sub`, comment,
  timestamp and the AI snapshot. It is append-only: `@Immutable` entity, a repository without delete/update methods
  (not a `JpaRepository`), and a database trigger that refuses `UPDATE`/`DELETE`. `TRUNCATE` is not blocked (not an
  application path); in production the application's database role should also lack `UPDATE`/`DELETE` on the table
  and the ability to disable triggers (deployment hardening, not yet done). V6 also adds `property_status_valid`
  (`status IN ('SUBMITTED','APPROVED','REJECTED')`); the migration fails and rolls back if existing rows violate it.
- **Privacy:** only the opaque `sub` is stored; logs contain property id and decision, never the comment.
- **Landowners** see only `status` on their own properties. Applicant-facing decision explanations are a future step.

### Remaining gaps
- No reversal/re-decision, "request more information", or notifications (out of scope for v1).
- Property data cannot be edited today; if editing is added, decisions must be invalidated or snapshot the data decided on.
- Two accounts for one person bypass the conflict check; production DB role grants and trigger protection from superusers
  are deployment tasks. Authentication-failure audit logging is still missing. Frontend OIDC integration is not done.
- V5 and V6 have not been applied to the development database; Flyway applies them on the next backend start.

## Step 7: Angular sign-in (done)

**Flow:** Authorization Code + PKCE (S256) against the IdP (Keycloak locally, Cognito in production), implemented with
`angular-auth-oidc-client` 22.0.3 (pinned). Public client, no secret. Configuration lives in `frontend/src/environments`
(`oidc.authority`, `clientId`, `scope`, `rolesClaim`); the production values are deployment-time placeholders. A build with them empty
does not run unauthenticated: `main.ts` catches the configuration error and shows a start-up error message.

| Concern | Implementation |
|---|---|
| Login | `authGuard` on the app shell sends anonymous users to the IdP and remembers the requested URL; `/auth/callback` completes the redirect and forwards there. Only in-app absolute paths are accepted as return URLs (no open redirect). |
| Token storage | **Memory only.** `SplitTokenStorage` keeps tokens and user data in memory and writes only the redirect-surviving login values (PKCE verifier, state, nonce, the IdP endpoint URLs) to `sessionStorage`. A page reload starts a new sign-in, which is silent while the IdP session lives. |
| Bearer header | The library's interceptor adds it to URLs under `environment.apiBaseUrl` (`/api`) only. |
| Renewal | Refresh-token renewal 60 s before expiry (access tokens last 15 min). Concurrent refreshes share one request. |
| 401 from the API | `unauthorizedInterceptor` refreshes once and replays the request; a failed refresh or a second 401 ends the session and signs in again. It never loops. |
| Renewal failure | `SilentRenewFailed` clears local state and sends the user back to sign in. |
| Logout | Revokes the refresh token, ends the IdP session (RP-initiated logout) and lands on the public `/signed-out` page. If revocation fails the IdP session is still ended. |
| UI roles | Read from the access token's `cognito:groups` claim for display only. The backend remains the authority; guards are UI hints. |

**Verified end to end** (real Keycloak, real backend on a throwaway database, headless browser; your development database
was not used): redirect carries `code_challenge_method=S256`, state and nonce; login as officer and as landowner shows the
right role; **no JWT is present in `localStorage` or `sessionStorage`**; `/api` calls carry the Bearer token (officer list
200, officer `POST /api/properties` 403, landowner create 201 and review/decision 403); the library renewed tokens with
`refresh_token` grants and the API kept working; deep links (`/dashboard?tab=1#frag`) survive the login; logout ends the
Keycloak session (a protected link shows the login form again); terminating the user's Keycloak session made the next
renewal fail and the app returned to sign-in. Defects found this way and fixed: the library keeps the IdP endpoint
URLs in the same blob as the tokens (needed after the redirect), and its default `postLoginRoute`/`unauthorizedRoute`
dropped deep links and pointed at a route that does not exist.

### Review of Step 7 (code-review at high effort) and what was done
Fixed: a configuration error no longer leaves a blank page (shown message, see above); if every logout path fails the user
is moved to `/signed-out` instead of staying on a protected page; the session-loss guard is time-boxed (10 s) instead of a
permanent latch; a late library event cannot repopulate the header during sign-out; the Bearer rule and the 401 handler
now use the same `/api/` prefix (so `/apiary` gets no token); the error interceptor no longer disguises non-HTTP errors.
Accepted and documented below: silent failure when the IdP is unreachable at sign-in, the Cognito logout path, parallel
401s with rotating refresh tokens, and stale one-time login values in `sessionStorage`.

### Remaining gaps and risks
- If the IdP or its discovery document is unreachable, the library only logs the failure of `authorize()`; the guard then
  leaves an empty page with no message or retry (the library gives no failure signal to hook into). A health-aware
  start page is a possible follow-up.
- **Cognito logout is the most likely thing to need work:** Cognito's discovery has no standard `end_session_endpoint`
  or `revocation_endpoint` (it uses `/logout?client_id=…&logout_uri=…` and `/oauth2/revoke`). `logout()` falls back
  to a local sign-out and `/signed-out`, but the Cognito session and refresh token would stay alive until that is configured
  (custom logout URL + revocation).
- Several API calls failing with 401 at once share one refresh, but a late 401 from a request sent before that refresh
  can trigger a second one. This is harmless with Keycloak's default (refresh-token reuse allowed); with refresh-token
  rotation it could end the session, so re-check when moving to Cognito/rotation.
- Not exercised against Cognito (different token shape handled by configuration: `cognito:groups`, `client_id`, `token_use`).
- The storage split relies on the library's internal field names; a library upgrade that renames them fails closed (sign-in
  breaks) and is caught by `split-token-storage.spec.ts` and a manual login. Re-test sign-in after upgrading it.
- Memory-only tokens mean a reload re-runs the redirect; multiple tabs each sign in separately.
- Leftover one-time login values stay in `sessionStorage` until the tab closes (not credentials).
- Role-aware navigation and role guards are not built yet (the data is available from `AuthService.roles()`).
- The error interceptor still throws a plain `ApiError`, and a strict CSP is not configured (see the scaffold audit).
