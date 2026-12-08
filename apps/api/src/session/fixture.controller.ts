import { randomBytes } from "node:crypto";
import { promisify } from "node:util";
import {
  Catch,
  Controller,
  Delete,
  Get,
  Inject,
  Patch,
  Post,
  Req,
  Res,
  UseFilters,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
import type { Request, Response } from "express";
import {
  requireCsrf,
  requireSameOrigin,
  sendSessionError,
  SessionRequestError,
} from "./protection.ts";
import { SessionService } from "./session.service.ts";

declare module "express-session" {
  interface SessionData {
    fixture?: { marker: "created" | "updated"; csrfToken: string };
  }
}

@Catch()
class FixtureErrorFilter implements ExceptionFilter {
  catch(error: unknown, context: ArgumentsHost) {
    sendSessionError(
      context.switchToHttp().getResponse<Response>(),
      error instanceof SessionRequestError ? error.code : "INTERNAL_ERROR",
    );
  }
}

@Controller("session-fixture")
@UseFilters(FixtureErrorFilter)
export class SessionFixtureController {
  private readonly sessions: SessionService;

  constructor(@Inject(SessionService) sessions: SessionService) {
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
      throw new SessionRequestError("VALIDATION_FAILED");
    }
    fixture.marker = "updated";
    await promisify(request.session.save).call(request.session);
    response.set("Cache-Control", "no-store").json({ marker: fixture.marker });
  }

  @Delete()
  async destroy(@Req() request: Request, @Res() response: Response) {
    const { cookie, cookieName } = this.sessions.config;
    requireSameOrigin(request, this.sessions.config);
    requireCsrf(request, this.requireMarker(request).csrfToken);
    await promisify(request.session.destroy).call(request.session);

    response
      .clearCookie(cookieName, {
        path: cookie.path,
        httpOnly: cookie.httpOnly,
        sameSite: cookie.sameSite,
        secure: cookie.secure,
      })
      .set("Cache-Control", "no-store")
      .status(204)
      .end();
  }

  private requireMarker(request: Request) {
    if (!request.session.fixture) throw new SessionRequestError("AUTH_REQUIRED");
    return request.session.fixture;
  }
}
