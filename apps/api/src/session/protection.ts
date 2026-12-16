import { timingSafeEqual } from "node:crypto";
import { TLSSocket } from "node:tls";
import type { Request } from "express";
import { ApiError } from "../errors/api-error.ts";
import type { SessionConfig } from "./config.ts";
import { hasVerifiedWebTls } from "./web-proxy.ts";

export function requireSameOrigin(request: Request, config: SessionConfig) {
  const site = request.get("sec-fetch-site");
  const secure =
    hasVerifiedWebTls(request) ||
    (request.socket instanceof TLSSocket && request.socket.encrypted) ||
    (request.secure && request.get("x-forwarded-proto") === "https");
  if (
    request.get("origin") !== config.origin ||
    (site !== undefined && site !== "same-origin") ||
    request.get("sec-fetch-mode") === "navigate" ||
    (config.cookie.secure && !secure)
  ) {
    throw new ApiError("CSRF_INVALID");
  }
}

export function requireCsrf(request: Request, expected: string) {
  const value = request.get("x-csrf-token");
  if (
    !value ||
    !/^[A-Za-z0-9_-]{43}$/.test(value) ||
    !timingSafeEqual(Buffer.from(value), Buffer.from(expected))
  ) {
    throw new ApiError("CSRF_INVALID");
  }
}
