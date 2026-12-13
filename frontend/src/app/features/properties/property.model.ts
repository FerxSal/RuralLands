/**
 * Mirrors the backend's `PropertyResponse` (Spring Boot, record in `property/PropertyResponse.java`).
 * `owner` is deliberately absent: the API never returns it.
 */
export type PropertyStatus = 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'CORRECTIONS_REQUESTED';

export interface Property {
  id: string;
  title: string;
  /** Hectares (BigDecimal on the server, serialised as a JSON number). */
  areaHectares: number;
  latitude: number;
  longitude: number;
  cropType: string;
  description: string | null;
  status: PropertyStatus;
  /** ISO-8601 instant. */
  createdAt: string;
}

/**
 * Body of `POST /api/properties` (backend `CreatePropertyRequest`). It has no owner: ownership is set by the server from
 * the access token, and anything of that kind sent here would be ignored.
 */
export interface CreatePropertyRequest {
  title: string;
  areaHectares: number;
  latitude: number;
  longitude: number;
  cropType: string;
  /** Optional; `null` (never an empty string) when the user left it blank. */
  description: string | null;
}

/** Body of `PUT /api/properties/{id}` (backend `UpdatePropertyRequest`): the Overview and Location facts. */
export interface UpdatePropertyRequest {
  areaHectares: number;
  latitude: number;
  longitude: number;
  cropType: string;
}

/**
 * The parts of Spring Data's `Page` JSON that the UI relies on. The server sends more (`pageable`, `sort`, `first`,
 * `last`, ...) but Spring documents that raw shape as unstable, so nothing else is read.
 */
export interface Page<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  /** Zero-based index of this page. */
  number: number;
  size: number;
}
