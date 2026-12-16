import { timingSafeEqual } from "node:crypto";
import type { Request, RequestHandler } from "express";

const securedRequests = new WeakSet<Request>();

export function hasVerifiedWebTls(request: Request) {
  return securedRequests.has(request);
}

/** Authenticate the private Web hop before express-session can consume its protocol header. */
export function verifyWebTls(secret: string): RequestHandler {
  const expected = Buffer.from(secret);
  return (request, _response, next) => {
    const proof = request.headersDistinct["x-ph-web-proxy"];
    delete request.headers["x-ph-web-proxy"];
    for (const name of Object.keys(request.headers)) {
      if (name === "forwarded" || name.startsWith("x-forwarded-")) delete request.headers[name];
    }
    if (proof?.length === 1) {
      const supplied = Buffer.from(proof[0]);
      if (supplied.length === expected.length && timingSafeEqual(supplied, expected)) {
        securedRequests.add(request);
        request.headers["x-forwarded-proto"] = "https";
      }
    }
    next();
  };
}
