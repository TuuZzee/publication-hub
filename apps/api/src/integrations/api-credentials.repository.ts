import { Inject, Injectable } from "@nestjs/common";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { DatabaseService } from "../database/database.module.ts";
import { apiCredentials } from "../database/schema.ts";
import { observeDatabase } from "../observability/database-logging.ts";
import { draftCreationScope } from "./draft-scope.ts";
import { generateDraftToken, hashDraftToken } from "./draft-token.ts";

const dayMs = 24 * 60 * 60 * 1_000;
export const maximumCredentialDays = 365;

@Injectable()
export class ApiCredentialsRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async issue(days: number) {
    if (!Number.isInteger(days) || days < 1 || days > maximumCredentialDays) {
      throw new RangeError("Invalid credential lifetime.");
    }
    const token = generateDraftToken();
    const createdAt = new Date();
    const expiresAt = new Date(createdAt.getTime() + days * dayMs);
    const scope = draftCreationScope;
    const [credential] = await observeDatabase("apiCredentials.issue", () =>
      this.database.db
        .insert(apiCredentials)
        .values({ keyHash: hashDraftToken(token), scope, createdAt, expiresAt })
        .returning({ id: apiCredentials.id }),
    );
    if (!credential) throw new Error("Credential issuance did not return an ID.");
    return { token, id: credential.id, scope, expiresAt };
  }

  async findActiveScope(keyHash: string) {
    const [credential] = await observeDatabase("apiCredentials.findActiveScope", () =>
      this.database.db
        .select({ scope: apiCredentials.scope })
        .from(apiCredentials)
        .where(
          and(
            eq(apiCredentials.keyHash, keyHash),
            isNull(apiCredentials.revokedAt),
            gt(apiCredentials.expiresAt, new Date()),
          ),
        )
        .limit(1),
    );
    return credential?.scope;
  }

  async revoke(id: string): Promise<"revoked" | "already-revoked" | "unknown"> {
    return observeDatabase("apiCredentials.revoke", async () => {
      const [revoked] = await this.database.db
        .update(apiCredentials)
        .set({ revokedAt: sql`greatest(statement_timestamp(), ${apiCredentials.createdAt})` })
        .where(and(eq(apiCredentials.id, id), isNull(apiCredentials.revokedAt)))
        .returning({ id: apiCredentials.id });
      if (revoked) return "revoked";

      const [existing] = await this.database.db
        .select({ id: apiCredentials.id })
        .from(apiCredentials)
        .where(eq(apiCredentials.id, id));
      return existing ? "already-revoked" : "unknown";
    });
  }
}
