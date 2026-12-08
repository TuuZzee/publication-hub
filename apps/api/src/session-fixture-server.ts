import { startApi } from "./bootstrap.ts";
import { ConfigurationError } from "./config.ts";
import { connectTestDatabase } from "./database/connection.ts";
import { SessionFixtureController } from "./session/fixture.controller.ts";

await startApi(async () => {
  if (process.env.NODE_ENV !== "test" || process.env.HOST !== "127.0.0.1") {
    throw new ConfigurationError(
      "The session fixture requires NODE_ENV=test and a loopback listener.",
    );
  }
  const database = await connectTestDatabase();
  await database.close();
  return database.url;
}, SessionFixtureController);
