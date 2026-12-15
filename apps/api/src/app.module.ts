import { Controller, Get, Header, Module, type DynamicModule, type Type } from "@nestjs/common";
import { HealthResponseSchema } from "@publication-hub/contracts";
import { AuthModule } from "./auth/auth.module.ts";
import { DatabaseModule, DatabaseService } from "./database/database.module.ts";
import { ReadinessController } from "./health/readiness.controller.ts";
import { IntegrationsModule } from "./integrations/integrations.module.ts";
import { DocsController } from "./openapi/docs.controller.ts";
import { PostsModule } from "./posts/posts.module.ts";
import type { SessionConfig } from "./session/config.ts";
import { SessionService } from "./session/session.service.ts";

@Controller("health")
class HealthController {
  @Get("live")
  @Header("Cache-Control", "no-store")
  live() {
    return HealthResponseSchema.parse({ status: "ok" });
  }
}

@Module({ controllers: [HealthController, ReadinessController] })
export class AppModule {
  static register(
    url?: URL,
    config?: SessionConfig,
    fixtureController?: Type,
    docsEnabled = false,
  ): DynamicModule {
    const database = DatabaseModule.register(url);
    const auth = AuthModule.register(database, config);
    const posts = PostsModule.register(database, auth);
    return {
      module: AppModule,
      imports: [database, auth, posts, IntegrationsModule.register(database, posts, auth)],
      controllers: [
        ...(fixtureController ? [fixtureController] : []),
        ...(docsEnabled ? [DocsController] : []),
      ],
      providers: [
        {
          provide: SessionService,
          inject: [DatabaseService],
          useFactory: (database: DatabaseService) =>
            config ? new SessionService(config, database.pool) : null,
        },
      ],
    };
  }
}
