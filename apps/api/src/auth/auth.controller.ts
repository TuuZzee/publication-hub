import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { LoginSchema, SessionStatusSchema, type Login } from "@publication-hub/contracts";
import type { Request, Response } from "express";
import { ZodValidationPipe } from "../errors/zod-validation.ts";
import type { SessionConfig } from "../session/config.ts";
import { clearSessionCookie } from "../session/session.service.ts";
import { AuthService } from "./auth.service.ts";
import { AdminSessionGuard, CsrfGuard, OriginGuard, SESSION_CONFIG } from "./guards.ts";

@Controller("auth")
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(SESSION_CONFIG) private readonly config: SessionConfig,
  ) {}

  @Post("login")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  login(@Req() request: Request, @Body(new ZodValidationPipe(LoginSchema)) credentials: Login) {
    return this.auth.login(request, credentials);
  }

  @Get("session")
  @Header("Cache-Control", "no-store")
  async session(@Req() request: Request) {
    return SessionStatusSchema.parse(
      (await this.auth.authenticated(request)) ?? { authenticated: false },
    );
  }

  @Post("logout")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  @UseGuards(AdminSessionGuard, CsrfGuard)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(request);
    clearSessionCookie(response, this.config);
  }
}
