import {
  CreateApiCredentialSchema,
  IssuedApiCredentialSchema,
  draftCreationScope,
} from "@publication-hub/contracts";
import { expect, it } from "vitest";
import { credentialMetadata } from "../src/integrations/api-credential-metadata.ts";
import { nextDraftAttempt } from "../src/integrations/draft-rate-limit.ts";
import { generateDraftToken } from "../src/integrations/draft-token.ts";

const createdAt = new Date("2030-01-01T00:00:00Z");
const expiresAt = new Date("2030-01-02T00:00:00Z");
const fixture = {
  id: "51bbaf32-f479-45a1-a853-d791cb04a950",
  name: null,
  scope: draftCreationScope,
  createdAt,
  expiresAt,
  revokedAt: null,
  keyHash: "fixture hash",
  draftAttempts: 29,
};

it("validates the credential name and lifetime without accepting permissions", () => {
  expect(CreateApiCredentialSchema.parse({ name: "  Local Codex  ", expiresInDays: 30 })).toEqual({
    name: "Local Codex",
    expiresInDays: 30,
  });
  for (const value of [
    { name: " ", expiresInDays: 30 },
    { name: "x".repeat(81), expiresInDays: 30 },
    { name: "Codex", expiresInDays: 0 },
    { name: "Codex", expiresInDays: 366 },
    { name: "Codex", expiresInDays: 1.5 },
    { name: "Codex", expiresInDays: 30, scope: "admin" },
  ])
    expect(CreateApiCredentialSchema.safeParse(value).success).toBe(false);
});

it("serializes only metadata and gives revocation precedence over expiry", () => {
  const metadata = credentialMetadata(fixture, createdAt);
  expect(metadata).toEqual({
    id: fixture.id,
    name: null,
    scope: draftCreationScope,
    status: "active",
    createdAt: createdAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    revokedAt: null,
  });
  expect(credentialMetadata(fixture, expiresAt).status).toBe("expired");
  expect(credentialMetadata({ ...fixture, revokedAt: createdAt }, expiresAt).status).toBe(
    "revoked",
  );
  expect(
    IssuedApiCredentialSchema.safeParse({ credential: metadata, token: generateDraftToken() })
      .success,
  ).toBe(true);
  expect(
    IssuedApiCredentialSchema.safeParse({
      credential: { ...metadata, keyHash: fixture.keyHash },
      token: generateDraftToken(),
    }).success,
  ).toBe(false);
});

it("allows the 30th attempt and resets the fixed window at the boundary", () => {
  const beforeReset = new Date(createdAt.getTime() + 3_599_999);
  const atReset = new Date(createdAt.getTime() + 3_600_000);
  expect(nextDraftAttempt(null, 0, createdAt)).toEqual({
    draftWindowStartedAt: createdAt,
    draftAttempts: 1,
  });
  expect(nextDraftAttempt(createdAt, 29, beforeReset)).toEqual({
    draftWindowStartedAt: createdAt,
    draftAttempts: 30,
  });
  expect(() => nextDraftAttempt(createdAt, 30, beforeReset)).toThrow(
    expect.objectContaining({ code: "RATE_LIMITED" }),
  );
  expect(nextDraftAttempt(createdAt, 30, atReset)).toEqual({
    draftWindowStartedAt: atReset,
    draftAttempts: 1,
  });
});
