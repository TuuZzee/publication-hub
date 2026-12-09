import { Controller, Get, Module, type DynamicModule, type Type } from "@nestjs/common";
import { HealthResponseSchema } from "@publication-hub/contracts";
import { DatabaseModule, DatabaseService } from "./database/database.module.ts";
import { PostsModule } from "./posts/posts.module.ts";
import type { SessionConfig } from "./session/config.ts";
import { SessionService } from "./session/session.service.ts";

@Controller("health")
class HealthController {
  @Get("live")
  live() {
    return HealthResponseSchema.parse({ status: "ok" });
  }
}

@Module({ controllers: [HealthController] })
export class AppModule {
  static register(url?: URL, config?: SessionConfig, fixtureController?: Type): DynamicModule {
    const database = DatabaseModule.register(url);
    return {
      module: AppModule,
      imports: [database, PostsModule.register(database)],
      controllers: fixtureController ? [fixtureController] : [],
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
