import "server-only";

import { REQUEST_CLIENT_HEADER } from "@publication-hub/contracts";
import { cookies } from "next/headers";
import { apiInternalOrigin } from "./api-origin";

export async function readApiWithSession(path: `/api/${string}`) {
  const origin = apiInternalOrigin();
  const destination = new URL(path, origin);
  if (destination.origin !== origin || !destination.pathname.startsWith("/api/")) {
    throw new Error("The API request must target the configured /api/ path.");
  }

  const secure = URL.parse(process.env.PUBLIC_BASE_URL ?? "")?.protocol === "https:";
  const name = secure ? "__Host-ph.sid" : "ph.local.sid";
  const cookie = (await cookies()).get(name);
  return fetch(destination, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5_000),
    headers: {
      [REQUEST_CLIENT_HEADER]: "web-server",
      ...(cookie && { cookie: `${name}=${encodeURIComponent(cookie.value)}` }),
    },
  });
}
