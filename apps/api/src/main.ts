import { startApi } from "./bootstrap.ts";
import { readDatabaseUrl } from "./database/config.ts";

await startApi(() => readDatabaseUrl());
