import { Injectable, Module, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { readDatabaseUrl } from "./config.ts";
import { connectDatabase, DatabaseConnectionError, type DatabaseConnection } from "./connection.ts";

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private connection?: DatabaseConnection;

  get db() {
    if (!this.connection) {
      throw new DatabaseConnectionError("DATABASE_URL is required to use PostgreSQL.");
    }
    return this.connection.db;
  }

  async onModuleInit() {
    const url = readDatabaseUrl();
    if (url) {
      this.connection = await connectDatabase(url);
    }
  }

  async onModuleDestroy() {
    await this.connection?.close();
  }
}

@Module({ providers: [DatabaseService], exports: [DatabaseService] })
export class DatabaseModule {}
