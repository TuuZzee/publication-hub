import { ConsoleLogger } from "@nestjs/common";
import { readLogLevels } from "../config.ts";

export function createLogger(env = process.env) {
  return new ConsoleLogger({
    logLevels: readLogLevels(env),
    json: env.NODE_ENV === "production",
  });
}
