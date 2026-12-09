import { expect, it } from "vitest";
import { LoginLimiter } from "../src/auth/login-limiter.ts";

it("bounds reservations and permits recovery when the fixed window expires", () => {
  const limiter = new LoginLimiter();
  for (let index = 0; index < 5; index++) limiter.reserve(0)(false);
  expect(() => limiter.reserve(59_999)).toThrow(expect.objectContaining({ code: "RATE_LIMITED" }));
  expect(() => limiter.reserve(60_000)(true)).not.toThrow();
});

it("refunds successful attempts and caps concurrent verification across window boundaries", () => {
  const limiter = new LoginLimiter();
  for (let index = 0; index < 8; index++) limiter.reserve(0)(true);
  const pending = Array.from({ length: 5 }, () => limiter.reserve(0));
  expect(() => limiter.reserve(60_000)).toThrow(expect.objectContaining({ code: "RATE_LIMITED" }));
  for (const finish of pending) finish(false);
  expect(() => limiter.reserve(60_000)(true)).not.toThrow();
});
