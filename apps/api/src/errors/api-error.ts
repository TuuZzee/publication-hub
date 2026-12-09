import type { ApiErrorCode } from "@publication-hub/contracts";

export const apiErrors = {
  VALIDATION_FAILED: { status: 400, message: "Invalid request" },
  REQUEST_REJECTED: { status: 400, message: "Request rejected" },
  AUTH_REQUIRED: { status: 401, message: "Session required" },
  INVALID_CREDENTIALS: { status: 401, message: "Invalid credentials" },
  INVALID_API_KEY: { status: 401, message: "Invalid API key" },
  CSRF_INVALID: { status: 403, message: "Invalid request origin or CSRF token" },
  FORBIDDEN: { status: 403, message: "Access denied" },
  INSUFFICIENT_SCOPE: { status: 403, message: "Insufficient permissions" },
  POST_NOT_FOUND: { status: 404, message: "Post not found" },
  NOT_FOUND: { status: 404, message: "Resource not found" },
  SLUG_CONFLICT: { status: 409, message: "Slug already in use" },
  CONFLICT: { status: 409, message: "Request conflicts with current state" },
  POST_STATE_CONFLICT: { status: 409, message: "Post cannot be modified in its current state" },
  RATE_LIMITED: { status: 429, message: "Too many requests" },
  INTERNAL_ERROR: { status: 500, message: "Internal error" },
  SERVICE_UNAVAILABLE: { status: 503, message: "Service unavailable" },
} satisfies Record<ApiErrorCode, { status: number; message: string }>;

export class ApiError extends Error {
  readonly code: ApiErrorCode;

  constructor(code: ApiErrorCode) {
    super(apiErrors[code].message);
    this.code = code;
  }
}
