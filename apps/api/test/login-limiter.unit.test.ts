import { expect, it } from "vitest";
import { LoginLimiter } from "../src/auth/login-limiter.ts";

const peer = "192.0.2.1";
const limited = expect.objectContaining({ code: "RATE_LIMITED" });

it("recovers after a fixed minute and assigns independent budgets to distinct socket peers", () => {
  const limiter = new LoginLimiter();
  for (let attempt = 0; attempt < 5; attempt++) limiter.reserve(peer, 0)(false);
  expect(() => limiter.reserve(peer, 59_999)).toThrow(limited);
  expect(() => limiter.reserve(`::ffff:${peer}`, 59_999)).toThrow(limited);
  limiter.reserve("192.0.2.2", 59_999)(true);
  limiter.reserve(peer, 60_000)(true);
});

it("refunds successes and caps pending attempts across peers and windows", () => {
  const limiter = new LoginLimiter();
  for (let attempt = 0; attempt < 8; attempt++) limiter.reserve(peer, 0)(true);
  const pending = Array.from({ length: 5 }, (_, index) =>
    limiter.reserve(`192.0.2.${index + 1}`, 0),
  );
  expect(() => limiter.reserve("192.0.2.6", 60_000)).toThrow(limited);
  pending[0](false);
  limiter.reserve("192.0.2.6", 60_000)(true);
  for (const finish of pending.slice(1)) finish(true);
});

it("bounds address state, shares overflow and unknown peers, and reclaims expired windows", () => {
  const limiter = new LoginLimiter();
  for (let index = 0; index < 256; index++)
    limiter.reserve(`2001:db8::${index.toString(16)}`, 0)(false);
  for (let attempt = 0; attempt < 5; attempt++) limiter.reserve(`203.0.113.${attempt}`, 1)(false);
  expect(() => limiter.reserve("203.0.113.5", 59_999)).toThrow(limited);
  expect(() => limiter.reserve(undefined, 59_999)).toThrow(limited);
  expect(() => limiter.reserve("invalid-peer", 59_999)).toThrow(limited);
  limiter.reserve("2001:db8::ff", 59_999)(true);
  limiter.reserve("203.0.113.5", 60_000)(true);
  expect(() => limiter.reserve(undefined, 60_000)).toThrow(limited);
  limiter.reserve(undefined, 60_001)(true);
});
