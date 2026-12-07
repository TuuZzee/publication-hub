import { z } from "zod";

export const API_ERROR_CODES = [
  "VALIDATION_FAILED",
  "AUTH_REQUIRED",
  "INVALID_CREDENTIALS",
  "INVALID_API_KEY",
  "CSRF_INVALID",
  "FORBIDDEN",
  "INSUFFICIENT_SCOPE",
  "POST_NOT_FOUND",
  "NOT_FOUND",
  "SLUG_CONFLICT",
  "POST_STATE_CONFLICT",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
  "SERVICE_UNAVAILABLE",
] as const;

export const ApiErrorCodeSchema = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export const ApiErrorResponseSchema = z.strictObject({
  error: z.strictObject({
    code: ApiErrorCodeSchema,
    message: z.string().trim().min(1),
    requestId: z.string().trim().min(1),
  }),
});
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;
