import { randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { Controller, Delete, Get, Inject, Patch, Post, Req, Res } from "@nestjs/common";
import { eq } from "drizzle-orm";
import type { Request, Response } from "express";
import { DatabaseService } from "../database/database.module.ts";
import { apiCredentials } from "../database/schema.ts";
import { ApiCredentialsRepository } from "../integrations/api-credentials.repository.ts";
import { ApiError } from "../errors/api-error.ts";
import { requireCsrf, requireSameOrigin } from "./protection.ts";
import { clearSessionCookie, SessionService } from "./session.service.ts";

declare module "express-session" {
  interface SessionData {
    fixture?: { marker: "created" | "updated"; csrfToken: string };
  }
}

@Controller("session-fixture")
export class SessionFixtureController {
  private readonly sessions: SessionService;

  constructor(
    @Inject(SessionService) sessions: SessionService,
    @Inject(DatabaseService) private readonly database: DatabaseService,
  ) {
    this.sessions = sessions;
  }

  @Post()
  async issue(@Req() request: Request, @Res() response: Response) {
    requireSameOrigin(request, this.sessions.config);
    // Replacing an existing session is also a state-changing operation.
    if (request.session.fixture) requireCsrf(request, request.session.fixture.csrfToken);
    await promisify(request.session.regenerate).call(request.session);
    const fixture = {
      marker: "created" as const,
      csrfToken: randomBytes(32).toString("base64url"),
    };
    request.session.fixture = fixture;
    if (request.query.lifetime === "short") request.session.cookie.maxAge = 2_000;
    await promisify(request.session.save).call(request.session);
    response.set("Cache-Control", "no-store").status(201).json(fixture);
  }

  @Get()
  read(@Req() request: Request, @Res() response: Response) {
    response.set("Cache-Control", "no-store").json({ marker: this.requireMarker(request).marker });
  }

  @Patch()
  async change(@Req() request: Request, @Res() response: Response) {
    requireSameOrigin(request, this.sessions.config);
    const fixture = this.requireMarker(request);
    requireCsrf(request, fixture.csrfToken);
    if (request.query.check !== "roundtrip" || request.body?.marker !== "updated") {
      throw new ApiError("VALIDATION_FAILED");
    }
    fixture.marker = "updated";
    await promisify(request.session.save).call(request.session);
    response.set("Cache-Control", "no-store").json({ marker: fixture.marker });
  }

  @Delete()
  async destroy(@Req() request: Request, @Res() response: Response) {
    requireSameOrigin(request, this.sessions.config);
    requireCsrf(request, this.requireMarker(request).csrfToken);
    await promisify(request.session.destroy).call(request.session);

    clearSessionCookie(response, this.sessions.config);
    response.set("Cache-Control", "no-store").status(204).end();
  }

  @Delete("mcp-credential")
  async revokeMcpFixture(@Req() request: Request, @Res() response: Response) {
    requireSameOrigin(request, this.sessions.config);
    requireCsrf(request, this.requireMarker(request).csrfToken);

    // Revoke only the synthetic credential seeded by this disposable fixture.
    const keyHash = process.env.PH_E2E_MCP_HASH;
    if (!keyHash) throw new ApiError("NOT_FOUND");
    const [credential] = await this.database.db
      .select({ id: apiCredentials.id })
      .from(apiCredentials)
      .where(eq(apiCredentials.keyHash, keyHash));
    if (!credential) throw new ApiError("NOT_FOUND");
    await new ApiCredentialsRepository(this.database).revoke(credential.id);
    response.set("Cache-Control", "no-store").status(204).end();
  }

  private requireMarker(request: Request) {
    if (!request.session.fixture) throw new ApiError("AUTH_REQUIRED");
    return request.session.fixture;
  }
}
