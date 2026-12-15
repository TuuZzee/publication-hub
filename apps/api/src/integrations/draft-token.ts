import { createHash, randomBytes } from "node:crypto";
import { DraftTokenSchema } from "@publication-hub/contracts";

const prefix = "phd_";

export function generateDraftToken() {
  return prefix + randomBytes(32).toString("base64url");
}

export function hashDraftToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function isDraftToken(token: string) {
  return DraftTokenSchema.safeParse(token).success;
}

export function parseDraftBearer(headers: { authorization?: string[] }) {
  const values = headers.authorization;
  if (values?.length !== 1) return undefined;
  const value = values[0];
  if (value?.slice(0, 7).toLowerCase() !== "bearer ") return undefined;

  const token = value.slice(7);
  return isDraftToken(token) ? token : undefined;
}
