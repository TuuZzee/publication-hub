import { Module, type DynamicModule } from "@nestjs/common";
import type { SessionConfig } from "../session/config.ts";
import { AdminRepository } from "./admin.repository.ts";
import { AuthController } from "./auth.controller.ts";
import { AuthService } from "./auth.service.ts";
import { AdminSessionGuard, CsrfGuard, OriginGuard, SESSION_CONFIG } from "./guards.ts";
import { LoginLimiter } from "./login-limiter.ts";

@Module({
  controllers: [AuthController],
  providers: [
    AdminRepository,
    AuthService,
    AdminSessionGuard,
    OriginGuard,
    CsrfGuard,
    LoginLimiter,
  ],
  exports: [AuthService, AdminSessionGuard, CsrfGuard, OriginGuard, SESSION_CONFIG],
})
export class AuthModule {
  static register(database: DynamicModule, config?: SessionConfig): DynamicModule {
    return {
      module: AuthModule,
      imports: [database],
      providers: [{ provide: SESSION_CONFIG, useValue: config ?? null }],
    };
  }
}
