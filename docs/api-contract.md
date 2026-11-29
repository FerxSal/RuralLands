# API contract (as implemented)

Verified against the controllers and DTOs in `src/main/java/org/example/rurallands/`. Base path: `/api`.
Errors use Spring `ProblemDetail` (`application/problem+json`). See `security.md`: **every `/api/**` call
currently returns 401 because no authentication can be performed**, so the contract below is untested
end-to-end from a client.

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

## Gaps vs. the frontend requirements (not implemented in the backend)

- Authentication, roles and a property owner (see `security.md`).
- Photo upload, area unit (hectares only), "additional information" field.
- Officer decision endpoint (approve / reject / request info) and reviewer comments.
- Search, status or crop filters on the list; dashboard statistics; registration history.
- CORS configuration.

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
