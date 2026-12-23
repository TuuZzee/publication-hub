import { createApi } from "../bootstrap.ts";
import { requireTestDatabaseUrl } from "../database/config.ts";
import { connectTestDatabase } from "../database/connection.ts";
import { probeConfig } from "./probe.ts";

async function start() {
  const url = requireTestDatabaseUrl();
  probeConfig(process.env, url);
  const connection = await connectTestDatabase();
  await connection.close();
  const app = await createApi(url, process.env, undefined, true);
  app.enableShutdownHooks();
  await app.listen(4190, "127.0.0.1");
}

start().catch(() => {
  console.error("Isolated MCP API failed to start. Check probe settings and test database.");
  process.exit(1);
});
