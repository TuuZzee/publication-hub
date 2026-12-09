import { Controller, Get, Header, Inject, Req } from "@nestjs/common";
import { HealthResponseSchema } from "@publication-hub/contracts";
import type { Request } from "express";
import { DatabaseService } from "../database/database.module.ts";
import { ApiError } from "../errors/api-error.ts";
import { observeDatabase } from "../observability/database-logging.ts";

export const readinessPath = "internal/health/ready";

/** The peer address comes from the socket. Forwarded requests are excluded even on loopback. */
export function isLocalProbe(request: Pick<Request, "socket" | "headers">) {
  const peer = request.socket.remoteAddress?.replace(/^::ffff:/, "");
  return (
    (peer === "127.0.0.1" || peer === "::1") &&
    !Object.keys(request.headers).some(
      (name) => name === "forwarded" || name.startsWith("x-forwarded-"),
    )
  );
}

@Controller()
export class ReadinessController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  @Get(readinessPath)
  @Header("Cache-Control", "no-store")
  async check(@Req() request: Request) {
    if (!isLocalProbe(request)) throw new ApiError("NOT_FOUND");
    try {
      await observeDatabase("database.readiness", () => {
        // pg bounds pool acquisition separately. This timeout applies to the probe query only.
        const query = { text: "SELECT 1", query_timeout: 1_000 };
        return this.database.pool.query(query);
      });
      return HealthResponseSchema.parse({ status: "ok" });
    } catch {
      throw new ApiError("SERVICE_UNAVAILABLE");
    }
  }
}
