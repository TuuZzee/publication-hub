import { randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { Inject, Injectable } from "@nestjs/common";
import {
  AdminUserSchema,
  AuthenticatedSessionSchema,
  CsrfTokenSchema,
  type Login,
} from "@publication-hub/contracts";
import type { Request } from "express";
import { z } from "zod";
import { ApiError } from "../errors/api-error.ts";
import { AdminRepository } from "./admin.repository.ts";
import { LoginLimiter } from "./login-limiter.ts";
import { createDummyPasswordHash, verifyAdminPassword } from "./password.ts";

const sessionIdentity = z.strictObject({ adminId: z.uuid(), csrfToken: CsrfTokenSchema });
declare module "express-session" {
  interface SessionData {
    admin?: z.infer<typeof sessionIdentity>;
  }
}

@Injectable()
export class AuthService {
  private readonly dummyHash = createDummyPasswordHash();

  constructor(
    @Inject(AdminRepository) private readonly admins: AdminRepository,
    @Inject(LoginLimiter) private readonly limiter: LoginLimiter,
  ) {}

  async login(request: Request, credentials: Login) {
    const finish = this.limiter.reserve(request.socket.remoteAddress);
    let succeeded = false;
    try {
      const admin = await this.admins.findCredentials(credentials.email);
      const valid = await verifyAdminPassword(
        admin?.passwordHash ?? this.dummyHash,
        credentials.password,
      );
      if (!admin || !valid) throw new ApiError("INVALID_CREDENTIALS");
      const administrator = AdminUserSchema.parse({ id: admin.id, email: admin.email });

      await promisify(request.session.regenerate).call(request.session);
      const csrfToken = randomBytes(32).toString("base64url");
      request.session.admin = { adminId: administrator.id, csrfToken };
      await promisify(request.session.save).call(request.session);
      succeeded = true;
      return AuthenticatedSessionSchema.parse({ authenticated: true, administrator, csrfToken });
    } finally {
      finish(succeeded);
    }
  }

  /** Revalidate the administrator against PostgreSQL for each authenticated request. */
  async authenticated(request: Request) {
    const state = sessionIdentity.safeParse(request.session?.admin);
    if (!state.success) return undefined;
    const administrator = await this.admins.findIdentity(state.data.adminId);
    if (!administrator) return undefined;
    return AuthenticatedSessionSchema.parse({
      authenticated: true,
      administrator,
      csrfToken: state.data.csrfToken,
    });
  }

  async logout(request: Request) {
    await promisify(request.session.destroy).call(request.session);
  }
}
