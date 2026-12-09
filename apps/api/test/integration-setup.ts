import { Logger } from "@nestjs/common";
import { createLogger } from "../src/observability/logger.ts";

// Repository tests can log before a Nest application has configured the logger.
Logger.overrideLogger(createLogger({ NODE_ENV: "test" }));
