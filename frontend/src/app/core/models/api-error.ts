/** RFC 7807 body returned by the Spring Boot backend (ProblemDetail). */
export interface ProblemDetail {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
}

/** Error shape the UI works with, regardless of what the server returned. */
export interface ApiError {
  status: number;
  title: string;
  message: string;
}
