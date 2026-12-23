import { writeFile } from "node:fs/promises";
import { createRemoteJWKSet, customFetch, jwtVerify } from "jose";
import { readScope, writeScope, type Probe } from "./probe.ts";

export function createVerifier(probe: Probe) {
  const keys = createRemoteJWKSet(new URL("/oauth2/jwks", probe.issuer), {
    timeoutDuration: 2000,
    cooldownDuration: 30000,
    cacheMaxAge: 300000,
    async [customFetch](url, options) {
      const response = await fetch(url, { ...options, redirect: "error" });
      if (!response.ok || !response.body) throw new Error("JWKS unavailable");
      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > 65536) throw new Error("Invalid JWKS");
        chunks.push(chunk);
      }
      return new Response(Buffer.concat(chunks));
    },
  });
  return async (authorization: string | undefined) => {
    const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(authorization ?? "")?.[1];
    if (!token || token.length > 8192) return 401;
    try {
      const { payload, protectedHeader } = await jwtVerify(token, keys, {
        issuer: probe.issuer,
        audience: probe.resource,
        algorithms: ["RS256"],
        requiredClaims: ["exp", "iat", "sub", "sid", "client_id", "scope"],
      });
      // Connect user access tokens have a resource audience and consent ID.
      // WorkOS does not promise a specific typ header.
      if (
        typeof protectedHeader.kid !== "string" ||
        !protectedHeader.kid ||
        protectedHeader.jku ||
        protectedHeader.jwk ||
        protectedHeader.x5u ||
        (protectedHeader.typ &&
          !["jwt", "at+jwt", "application/at+jwt"].includes(protectedHeader.typ.toLowerCase())) ||
        payload.aud !== probe.resource ||
        typeof payload.iat !== "number" ||
        payload.iat > Date.now() / 1000 ||
        typeof payload.scope !== "string" ||
        typeof payload.sid !== "string" ||
        !/^[!-~]{1,512}$/.test(payload.sid) ||
        !payload.sub ||
        !payload.client_id ||
        payload.sub === payload.client_id ||
        payload.sub_profile === "ai_agent" ||
        payload.nonce !== undefined ||
        (payload.token_use !== undefined && payload.token_use !== "access")
      )
        return 401;
      if (
        payload.sub !== probe.subject ||
        payload.client_id !== probe.client ||
        Date.now() >= probe.expires
      )
        return 403;
      const scopes = new Set(payload.scope.split(" "));
      // Deny-only bootstrap. Never overwrite a previous observation or auto-enrol.
      if (probe.mode === "identify") {
        if (probe.capture && scopes.has(readScope)) {
          try {
            await writeFile(probe.capture, payload.sid, { flag: "wx", mode: 0o600 });
          } catch {
            // A failed or repeated observation cannot authorize a client.
            return 403;
          }
        }
        return 403;
      }
      if (payload.sid !== probe.consent) return 403;
      if (!scopes.has(readScope)) return "insufficient_scope" as const;
      return {
        expires: payload.exp! * 1000,
        write: probe.mode !== "read" && scopes.has(writeScope),
      };
    } catch {
      return 401;
    }
  };
}
