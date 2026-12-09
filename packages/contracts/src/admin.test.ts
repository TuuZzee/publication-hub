import { expect, it } from "vitest";
import { AuthenticatedSessionSchema, LoginSchema, SessionStatusSchema } from "./index.js";

it("normalizes the administrator email and rejects unknown credential fields", () => {
  expect(LoginSchema.parse({ email: " Admin@Example.Test ", password: " value " })).toEqual({
    email: "admin@example.test",
    password: " value ",
  });
  expect(
    LoginSchema.safeParse({
      email: "admin@example.test",
      password: "value",
      administratorId: "spoof",
    }).success,
  ).toBe(false);
});

it("keeps both session variants strict and rejects exposed credentials", () => {
  const session = {
    authenticated: true,
    administrator: { id: "00000000-0000-4000-8000-000000000001", email: "admin@example.test" },
    csrfToken: "a".repeat(43),
  };
  expect(AuthenticatedSessionSchema.parse(session)).toEqual(session);
  expect(SessionStatusSchema.parse({ authenticated: false })).toEqual({ authenticated: false });
  expect(
    SessionStatusSchema.safeParse({ authenticated: false, csrfToken: session.csrfToken }).success,
  ).toBe(false);
  expect(AuthenticatedSessionSchema.safeParse({ ...session, sessionId: "opaque" }).success).toBe(
    false,
  );
  expect(
    AuthenticatedSessionSchema.safeParse({
      ...session,
      administrator: { ...session.administrator, passwordHash: "opaque" },
    }).success,
  ).toBe(false);
});
