import { randomUUID } from "node:crypto";
import type { RequestHandler, Response } from "express";

const requestIds = new WeakMap<Response, string>();

export function requestIdFor(response: Response): string {
  const existing = requestIds.get(response);
  if (existing) return existing;
  const id = randomUUID();
  requestIds.set(response, id);
  return id;
}

export const assignRequestId: RequestHandler = (_request, response, next) => {
  response.set({
    "X-Request-Id": requestIdFor(response),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  next();
};
