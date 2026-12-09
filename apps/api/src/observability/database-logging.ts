import { HttpException, Logger } from "@nestjs/common";
import { DrizzleQueryError } from "drizzle-orm";
import pg from "pg";
import { DatabaseConnectionError } from "../database/connection.ts";
import { ApiError } from "../errors/api-error.ts";
import { currentRequestId } from "./request-logging.ts";

const logger = new Logger("DatabaseOperation");

export function errorCategory(error: unknown) {
  if (
    error instanceof pg.DatabaseError ||
    error instanceof DrizzleQueryError ||
    error instanceof DatabaseConnectionError
  )
    return "database";
  if (error instanceof ApiError) return "application";
  if (error instanceof HttpException) return "framework";
  return "unexpected";
}

/** Record a fixed operation label and rethrow the exact failure to preserve rollback and API behavior. */
export async function observeDatabase<T>(operation: string, run: () => Promise<T>): Promise<T> {
  const started = performance.now();
  let category: string | undefined;
  try {
    return await run();
  } catch (error) {
    category = errorCategory(error);
    throw error;
  } finally {
    logger.debug({
      event: "database.operation",
      operation,
      requestId: currentRequestId(),
      durationMs: Math.round((performance.now() - started) * 100) / 100,
      outcome: category ? "failure" : "success",
      errorCategory: category,
    });
  }
}
