import type { ExecutionContext } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import type { ApiCredentialsRepository } from "../src/integrations/api-credentials.repository.ts";
import { draftCreationScope } from "../src/integrations/draft-scope.ts";
import {
  generateDraftToken,
  hashDraftToken,
  parseDraftBearer,
} from "../src/integrations/draft-token.ts";
import { DraftCredentialGuard } from "../src/integrations/integrations.module.ts";

describe("draft credential tokens", () => {
  it("generates opaque tokens backed by 32 random bytes and hashes the whole token", () => {
    const tokens = Array.from({ length: 32 }, generateDraftToken);
    expect(new Set(tokens).size).toBe(tokens.length);
    for (const token of tokens) {
      expect(/^phd_[A-Za-z0-9_-]{43}$/.test(token)).toBe(true);
      expect(Buffer.from(token.slice(4), "base64url").length).toBe(32);
      expect(parseDraftBearer({ authorization: [`bEaReR ${token}`] }) === token).toBe(true);
    }
    expect(hashDraftToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("rejects missing, ambiguous, unsupported and noncanonical credentials", () => {
    const token = generateDraftToken();
    for (const authorization of [
      [],
      [""],
      ["Bearer"],
      ["Bearer "],
      [`Basic ${token}`],
      [`Bearer  ${token}`],
      [`Bearer\t${token}`],
      [`Bearer ${token} \n`],
      [`Bearer ${token.slice(0, -1)}B`],
      [`Bearer ${token}, Bearer ${token}`],
      [`Bearer ${token}`, `Bearer ${token}`],
    ]) {
      expect(parseDraftBearer({ authorization }) === undefined).toBe(true);
    }
  });
});

it("checks active scope explicitly and leaves unexpected errors for the exception filter", async () => {
  const token = generateDraftToken();
  const context = {
    switchToHttp: () => ({
      getRequest: () => ({ headersDistinct: { authorization: [`Bearer ${token}`] } }),
    }),
  } as ExecutionContext;
  const findActiveScope = vi.fn();
  const guard = new DraftCredentialGuard({
    findActiveScope,
  } as unknown as ApiCredentialsRepository);
  findActiveScope.mockResolvedValue(undefined);
  await expect(guard.canActivate(context)).rejects.toMatchObject({ code: "INVALID_API_KEY" });
  findActiveScope.mockResolvedValue("fixture:unrelated");
  await expect(guard.canActivate(context)).rejects.toMatchObject({ code: "INSUFFICIENT_SCOPE" });
  findActiveScope.mockResolvedValue(draftCreationScope);
  await expect(guard.canActivate(context)).resolves.toBe(true);
  expect(findActiveScope.mock.calls.every(([digest]) => digest === hashDraftToken(token))).toBe(
    true,
  );
  findActiveScope.mockRejectedValue(new Error("fixture database failure"));
  await expect(guard.canActivate(context)).rejects.toThrow("fixture database failure");
});
