import { Controller, Get, Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.ts";

@Controller("health")
class HealthController {
  @Get("live")
  live() {
    return { status: "ok" };
  }
}

@Module({ imports: [DatabaseModule], controllers: [HealthController] })
export class AppModule {}
