/**
 * Mirrors the backend's `PropertyResponse` (Spring Boot, record in `property/PropertyResponse.java`).
 * `owner` is deliberately absent: the API never returns it.
 */
export type PropertyStatus = 'SUBMITTED' | 'APPROVED' | 'REJECTED';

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
