import {
  Catch,
  HttpException,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
import { ApiErrorResponseSchema, type ApiErrorCode } from "@publication-hub/contracts";
import { DrizzleQueryError } from "drizzle-orm";
import type { Response } from "express";
import pg from "pg";
import { ZodError } from "zod";
import { ApiError, apiErrors } from "./api-error.ts";
import { requestIdFor } from "./request-id.ts";
import { validationIssues } from "./zod-validation.ts";

const logger = new Logger("ApiExceptionFilter");
const httpCodes: Partial<Record<number, ApiErrorCode>> = {
  401: "AUTH_REQUIRED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  429: "RATE_LIMITED",
  503: "SERVICE_UNAVAILABLE",
};

function databaseCode(error: unknown): ApiErrorCode | undefined {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  if (!(cause instanceof pg.DatabaseError)) return undefined;
  if (cause.code === "23505" && cause.constraint === "posts_slug_unique") return "SLUG_CONFLICT";
  if (cause.code === "23505" && cause.constraint === "admin_users_email_unique") return "CONFLICT";
  if (cause.code === "23514" && cause.constraint === "posts_publication_state")
    return "POST_STATE_CONFLICT";
  return undefined;
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) {
      response.end();
      return;
    }

    const requestId = requestIdFor(response);
    const { code, status = apiErrors[code].status, issues } = this.classify(exception);

    if (status >= 500) logger.error(`${code} requestId=${requestId}`);

    response.set({ "Cache-Control": "no-store", "X-Request-Id": requestId });
    response.status(status).json(
      ApiErrorResponseSchema.parse({
        error: {
          code,
          message: apiErrors[code].message,
          requestId,
          ...(issues?.length ? { issues } : {}),
        },
      }),
    );
  }

  private classify(exception: unknown) {
    if (exception instanceof ApiError) return { code: exception.code };
    if (exception instanceof ZodError) {
      return { code: "VALIDATION_FAILED" as const, issues: validationIssues(exception) };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code = httpCodes[status];
      if (code) return { code, status };
      if (status >= 400 && status < 500) return { code: "VALIDATION_FAILED" as const, status };
    }
    return { code: databaseCode(exception) ?? "INTERNAL_ERROR" };
  }
}
