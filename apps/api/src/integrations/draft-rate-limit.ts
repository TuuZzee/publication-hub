import { ApiError } from "../errors/api-error.ts";

const attemptLimit = 30;
const windowMs = 60 * 60 * 1_000;

export function nextDraftAttempt(startedAt: Date | null, attempts: number, now: Date) {
  if (!startedAt || now.getTime() - startedAt.getTime() >= windowMs) {
    return { draftWindowStartedAt: now, draftAttempts: 1 };
  }
  if (attempts >= attemptLimit) throw new ApiError("RATE_LIMITED");
  return { draftWindowStartedAt: startedAt, draftAttempts: attempts + 1 };
}
