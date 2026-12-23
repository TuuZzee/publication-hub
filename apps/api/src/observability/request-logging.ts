import { AsyncLocalStorage } from "node:async_hooks";
import { Logger } from "@nestjs/common";
import { REQUEST_CLIENT_HEADER, RequestClientSchema } from "@publication-hub/contracts";
import type { Request, RequestHandler } from "express";
import { requestIdFor } from "../errors/request-id.ts";

const context = new AsyncLocalStorage<string>();
const logger = new Logger("HttpRequest");

export function currentRequestId() {
  return context.getStore();
}

export function routeTemplate(request: Request): string {
  const path: unknown = request.route?.path;
  return typeof path === "string" && path.startsWith("/") ? path : "<unmatched>";
}

export const logRequest: RequestHandler = (request, response, next) => {
  const requestId = requestIdFor(response);
  const started = performance.now();
  const claims = request.headersDistinct[REQUEST_CLIENT_HEADER];
  const client = claims?.length === 1 ? RequestClientSchema.safeParse(claims[0]).data : undefined;

  function finish() {
    response.off("finish", finish);
    response.off("close", finish);
    const interrupted = !response.writableFinished;
    const status = response.headersSent ? response.statusCode : null;
    logger.log({
      event: "http.request",
      requestId,
      client: client ?? "unknown",
      method: request.method,
      route: response.locals?.probe ? "/api/mcp" : routeTemplate(request),
      ...(response.locals?.probe && {
        mcp: { ...response.locals.probe, ...(interrupted && { result: "interrupted" }) },
      }),
      status,
      durationMs: Math.round((performance.now() - started) * 100) / 100,
      outcome: interrupted || (status !== null && status >= 400) ? "failure" : "success",
      interrupted,
    });
  }

  response.once("finish", finish);
  response.once("close", finish);
  context.run(requestId, next);
};
