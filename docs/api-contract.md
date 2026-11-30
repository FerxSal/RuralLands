# API contract (as implemented)

Verified against the controllers and DTOs in `src/main/java/org/example/rurallands/`. Base path: `/api`.
Errors use Spring `ProblemDetail` (`application/problem+json`).

**Authentication:** every `/api/**` call needs `Authorization: Bearer <access token>` (an OIDC JWT access token, see
`security.md`) from a user holding the `LANDOWNER` or `OFFICER` role. No token or an invalid one gives `401`; a valid
token without an allowed role, or for the wrong role, gives `403`. The Angular app obtains and sends the token itself
(Authorization Code + PKCE). The list endpoint below is verified end to end from the browser.

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/properties` | `CreatePropertyRequest` | `201` + `PropertyResponse`, `Location: /api/properties/{id}` |
| GET | `/api/properties` | Spring `Pageable` query params (`page`, `size`, `sort`) | `Page<PropertyResponse>` (no search or status/crop filters) |
| GET | `/api/properties/{id}` | n/a | `PropertyResponse`, `404` if missing |
| POST | `/api/properties/{propertyId}/reviews` | none | `201` new `ReviewResponse`, or `200` if one younger than the cooldown (default 60s) is reused |
| GET | `/api/properties/{propertyId}/reviews/latest` | n/a | `ReviewResponse`, `404` if none |

`CreatePropertyRequest`: `title` (required, ≤200), `areaHectares` (required, >0, ≤1,000,000), `latitude`
(required, −90..90), `longitude` (required, −180..180), `cropType` (required, ≤100), `description` (≤5000).

`PropertyResponse`: `id`, `title`, `areaHectares`, `latitude`, `longitude`, `cropType`, `description`,
`status` (`SUBMITTED | APPROVED | REJECTED`), `createdAt`.

`ReviewResponse`: `id`, `propertyId`, `modelName`, `promptVersion`, `suggestedStatus`
(`READY | NEEDS_REVIEW | REJECT`), `result` (nullable; `ReviewResult`, see `ReviewResult.java`), `warnings[]`,
`attempts`, `createdAt`.

## Property list as used by the Angular dashboard

`GET /api/properties?page={n}&size=12&sort=createdAt,desc`

- `page` is **zero-based** here. The app's own URL (`/dashboard?page=2`) is one-based, and the conversion happens in one place.
- `size` is 12 and the sort is fixed to newest first; the app never sends user-controlled sort values (the backend does not
  validate sort property names).
- What comes back depends on the token: a landowner receives only their own properties, an officer receives all of them
  (including legacy properties without an owner), filtered and counted in SQL. Anyone holding `OFFICER` is treated as an officer.
- The app reads only `content`, `totalElements`, `totalPages`, `number` and `size` from the response. Spring Data also
  sends `pageable`, `sort`, `first`, `last`, `empty` and `numberOfElements`; that raw shape is documented by Spring as unstable,
  so it is deliberately not relied on. `areaHectares`, `latitude` and `longitude` are JSON numbers; `description` may be `null`.
- A page beyond the last returns `200` with an empty `content` and the real `totalPages`; the app moves to the last page.

## Property registration as used by the Angular form

`POST /api/properties` with exactly `title`, `areaHectares`, `latitude`, `longitude`, `cropType` and `description`. The form
never sends anything about ownership: the owner is the token's `sub`, set by the server, and a submitted `ownerId` would be ignored.

- **Who:** the URL rule and the service both require the `LANDOWNER` role. An officer-only user gets `403`. A user holding both
  roles may register (the dashboard wording for them is still the officer's). The app shows the registration actions
  only to users holding `LANDOWNER`; that is a convenience, the API is what enforces it.
- **Client-side validation mirrors the DTO:** title required (not blank) and at most 200 characters; crop type required (not
  blank) and at most 100; description optional, at most 5000, sent as `null` when blank (the server would store `""` as is);
  area greater than 0 and at most 1,000,000; latitude -90..90; longitude -180..180. Text is trimmed before sending.
- **One deliberate extra rule:** area is limited to **2 decimal places**. Bean Validation does not limit decimals, but the column is
  `NUMERIC(12,2)` and rounds anything finer. Verified against the running API: `POST` with `12.345` returns `201` echoing `12.345`, while
  the next read returns `12.35`. Worse, `0.001` passes Bean Validation (it is above 0) but rounds to `0.00`, violates the database `CHECK (area_hectares > 0)` and
  returns **`500 Internal Server Error`** (Spring's default error JSON, not a `ProblemDetail`). The form's rule keeps users away from both. This is stricter
  than the API; a backend `@Digits(integer = 10, fraction = 2)` (and a minimum of 0.01) would close the gap properly.
- **`201 Created`** returns the `PropertyResponse` (status `SUBMITTED`) and a `Location` header. After success the app opens the
  dashboard (newest first) with a confirmation.
- **`400`** carries only Spring's generic `ProblemDetail` ("Invalid request content."); there is **no per-field detail**, so the app can only
  show a general message. `401` is handled by the HTTP interceptors (refresh and replay, or sign in again). `403` means the
  account may not register.
- **Not idempotent:** there is no idempotency key or duplicate check, so two identical requests create two properties. The form
  allows one request at a time and stays locked after success, but after a network error or `5xx` the outcome is unknown (the server may have
  saved it). The app then tells the user to check their list before submitting again.

## Gaps vs. the frontend requirements (not implemented in the backend)

- Photo upload, area unit (hectares only), "additional information" field.
- Field-level validation errors in `400` responses, an idempotency key (or duplicate rule) for registration, and decimal-precision validation of `areaHectares` (see above: `0.001` currently ends in a `500`).
- Search, status or crop filters on the list (so the dashboard has none), dashboard statistics, registration history.
- Per-status counts (the dashboard shows only the total, `totalElements`).
- A stable page serialisation (Spring Data `VIA_DTO`) would remove the dependence on the raw `PageImpl` JSON shape.

## Ownership (implemented)

Each property stores the registering landowner's OIDC subject (`owner_id`, never exposed or accepted in bodies).

| Endpoint | LANDOWNER | OFFICER |
|---|---|---|
| `POST /api/properties` | `201`, owner = token `sub` (a submitted `ownerId` is ignored) | `403` |
| `GET /api/properties` | own properties only (paged/sorted in SQL; others never counted) | all properties, including legacy |
| `GET /api/properties/{id}` | own, otherwise `404` (also for legacy and unknown ids) | any |
| `POST /api/properties/{id}/reviews`, `GET …/latest` | `403` (officers only) | any property, including legacy (`404` if none exists) |

Legacy properties (created before ownership, `owner_id` NULL) are visible to officers only. `401` is returned for a
missing/invalid token or a token without a valid `sub`; `403` for a valid token whose role is not allowed.

## Officer decisions (implemented, officers only)

| Method | Path | Request | Response |
|---|---|---|---|
| POST | `/api/properties/{id}/decisions` | `DecisionRequest` | `201` + `DecisionResponse`, `Location: /api/properties/{id}/decisions` |
| GET | `/api/properties/{id}/decisions` | n/a | `DecisionResponse[]`, newest first (at most one entry in v1) |

`DecisionRequest`: `decision` (required: `APPROVED` or `REJECTED`), `comment` (optional, ≤2000 characters; **required for
`REJECTED`, 10-2000 characters** after trimming). Unknown fields (`officerId`, `ownerId`, …) are ignored: the officer is the
token's `sub`, the property comes from the URL.

`DecisionResponse`: `id`, `propertyId`, `decision`, `comment`, `officerId`, `decidedAt`, `aiReviewId`, `aiSuggestedStatus`
(snapshot of the latest AI review at decision time; both `null` if none existed. The AI is informational and never required).

| Status | When |
|---|---|
| `201` | Decision recorded; `property.status` becomes `APPROVED`/`REJECTED` in the same transaction |
| `400` | Missing/unknown `decision`, rejection without a 10+ character comment, comment too long, malformed JSON |
| `401` | No/invalid token |
| `403` | Not an officer, **or the officer is the property's owner** (compared on the token `sub`, also for dual-role users) |
| `404` | No such property |
| `409` | Property already decided (decisions are terminal; duplicates and reversals are refused) |

Legacy properties (`owner_id` NULL) can be decided by any officer. Landowners never receive decision data: `PropertyResponse`
only shows `status`; comments, officer ids and AI snapshots are officer-only in this version.

## Authorization (target)

The planned authentication (OIDC Bearer JWT) and the per-endpoint role and ownership matrix are specified in
`security.md` Part 2. Until the backend implements it, every `/api/**` call returns `401`.
