import { randomUUID, timingSafeEqual } from "node:crypto";
import { TLSSocket } from "node:tls";
import { ApiErrorResponseSchema } from "@publication-hub/contracts";
import type { Request, Response } from "express";
import type { SessionConfig } from "./config.ts";

const errors = {
  VALIDATION_FAILED: { status: 400, message: "Invalid session fixture request" },
  AUTH_REQUIRED: { status: 401, message: "Session required" },
  CSRF_INVALID: { status: 403, message: "Invalid request origin or CSRF token" },
  INTERNAL_ERROR: { status: 500, message: "Internal error" },
} as const;

type SessionErrorCode = keyof typeof errors;

export class SessionRequestError extends Error {
  readonly code: SessionErrorCode;

  constructor(code: SessionErrorCode) {
    super(errors[code].message);
    this.code = code;
  }
}

export function sendSessionError(response: Response, code: SessionErrorCode) {
  const { status, message } = errors[code];
  const requestId = randomUUID();
  response.set({ "Cache-Control": "no-store", "X-Request-Id": requestId });
  response
    .status(status)
    .json(ApiErrorResponseSchema.parse({ error: { code, message, requestId } }));
}

export function requireSameOrigin(request: Request, config: SessionConfig) {
  const site = request.get("sec-fetch-site");
  const secure =
    (request.socket instanceof TLSSocket && request.socket.encrypted) ||
    (request.secure && request.get("x-forwarded-proto") === "https");
  if (
    request.get("origin") !== config.origin ||
    (site !== undefined && site !== "same-origin") ||
    request.get("sec-fetch-mode") === "navigate" ||
    (config.cookie.secure && !secure)
  ) {
    throw new SessionRequestError("CSRF_INVALID");
  }
}

export function requireCsrf(request: Request, expected: string) {
  const value = request.get("x-csrf-token");
  if (
    !value ||
    !/^[A-Za-z0-9_-]{43}$/.test(value) ||
    !timingSafeEqual(Buffer.from(value), Buffer.from(expected))
  ) {
    throw new SessionRequestError("CSRF_INVALID");
  }
}
