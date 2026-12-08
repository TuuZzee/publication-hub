import { Module, type DynamicModule, type OnApplicationShutdown } from "@nestjs/common";
import { connectDatabase, DatabaseConnectionError, type DatabaseConnection } from "./connection.ts";

export class DatabaseService implements OnApplicationShutdown {
  private readonly connection?: DatabaseConnection;

  constructor(connection?: DatabaseConnection) {
    this.connection = connection;
  }

  get db() {
    return this.requireConnection().db;
  }

  get pool() {
    return this.requireConnection().pool;
  }

  private requireConnection() {
    if (!this.connection)
      throw new DatabaseConnectionError("DATABASE_URL is required to use PostgreSQL.");
    return this.connection;
  }

  async onApplicationShutdown() {
    await this.connection?.close();
  }
}

@Module({})
export class DatabaseModule {
  static register(url?: URL): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [
        {
          provide: DatabaseService,
          useFactory: async () => new DatabaseService(url ? await connectDatabase(url) : undefined),
        },
      ],
      exports: [DatabaseService],
    };
  }
}
