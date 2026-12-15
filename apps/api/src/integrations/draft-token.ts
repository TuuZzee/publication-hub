import { createHash, randomBytes } from "node:crypto";

const prefix = "phd_";
// For 32 bytes, the final base64url character has two unused bits.
const tokenPattern = /^phd_[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;

export function generateDraftToken() {
  return prefix + randomBytes(32).toString("base64url");
}

export function hashDraftToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function isDraftToken(token: string) {
  return token.length === 47 && tokenPattern.test(token);
}

export function parseDraftBearer(headers: { authorization?: string[] }) {
  const values = headers.authorization;
  if (values?.length !== 1) return undefined;
  const value = values[0];
  if (value?.slice(0, 7).toLowerCase() !== "bearer ") return undefined;

  const token = value.slice(7);
  return isDraftToken(token) ? token : undefined;
}
