import { Inject, Injectable, type CanActivate, type ExecutionContext } from "@nestjs/common";
import type { Request } from "express";
import { ApiError } from "../errors/api-error.ts";
import type { SessionConfig } from "../session/config.ts";
import { requireCsrf, requireSameOrigin } from "../session/protection.ts";
import { AuthService } from "./auth.service.ts";

export const SESSION_CONFIG = Symbol("SESSION_CONFIG");

@Injectable()
export class AdminSessionGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext) {
    if (!(await this.auth.authenticated(context.switchToHttp().getRequest<Request>()))) {
      throw new ApiError("AUTH_REQUIRED");
    }
    return true;
  }
}

@Injectable()
export class OriginGuard implements CanActivate {
  constructor(@Inject(SESSION_CONFIG) private readonly config: SessionConfig | null) {}

  canActivate(context: ExecutionContext) {
    if (!this.config) throw new ApiError("SERVICE_UNAVAILABLE");
    requireSameOrigin(context.switchToHttp().getRequest<Request>(), this.config);
    return true;
  }
}

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(@Inject(OriginGuard) private readonly origin: OriginGuard) {}

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return true;
    this.origin.canActivate(context);
    const csrfToken = request.session?.admin?.csrfToken;
    if (!csrfToken) throw new ApiError("CSRF_INVALID");
    requireCsrf(request, csrfToken);
    return true;
  }
}
