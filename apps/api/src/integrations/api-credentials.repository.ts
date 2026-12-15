import { Inject, Injectable } from "@nestjs/common";
import { maximumCredentialDays, type Pagination } from "@publication-hub/contracts";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { DatabaseService } from "../database/database.module.ts";
import { apiCredentials } from "../database/schema.ts";
import { ApiError } from "../errors/api-error.ts";
import { observeDatabase } from "../observability/database-logging.ts";
import { credentialMetadata } from "./api-credential-metadata.ts";
import { nextDraftAttempt } from "./draft-rate-limit.ts";
import { draftCreationScope } from "./draft-scope.ts";
import { generateDraftToken, hashDraftToken } from "./draft-token.ts";

const dayMs = 24 * 60 * 60 * 1_000;
export { maximumCredentialDays };

const metadataColumns = {
  id: apiCredentials.id,
  name: apiCredentials.name,
  scope: apiCredentials.scope,
  createdAt: apiCredentials.createdAt,
  expiresAt: apiCredentials.expiresAt,
  revokedAt: apiCredentials.revokedAt,
};

@Injectable()
export class ApiCredentialsRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async issue(days: number, name: string | null = null) {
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
        .values({ keyHash: hashDraftToken(token), scope, name, createdAt, expiresAt })
        .returning(metadataColumns),
    );
    if (!credential) throw new Error("Credential issuance did not return an ID.");
    return {
      token,
      id: credential.id,
      scope,
      expiresAt,
      metadata: credentialMetadata(credential, createdAt),
    };
  }

  list({ page, limit }: Pagination) {
    return observeDatabase("apiCredentials.list", () =>
      this.database.db.transaction(
        async (tx) => {
          const [{ total }] = await tx.select({ total: count() }).from(apiCredentials);
          const rows = await tx
            .select(metadataColumns)
            .from(apiCredentials)
            .orderBy(desc(apiCredentials.createdAt), desc(apiCredentials.id))
            .limit(limit)
            .offset((page - 1) * limit);
          const now = new Date();
          return {
            data: rows.map((row) => credentialMetadata(row, now)),
            pagination: { page, limit, total },
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      ),
    );
  }

  admitDraftAttempt(keyHash: string) {
    return observeDatabase("apiCredentials.admitDraftAttempt", () =>
      this.database.db.transaction(async (tx) => {
        const [credential] = await tx
          .select({
            id: apiCredentials.id,
            scope: apiCredentials.scope,
            expiresAt: apiCredentials.expiresAt,
            revokedAt: apiCredentials.revokedAt,
            windowStartedAt: apiCredentials.draftWindowStartedAt,
            attempts: apiCredentials.draftAttempts,
          })
          .from(apiCredentials)
          .where(eq(apiCredentials.keyHash, keyHash))
          .for("update");
        // Read the database clock after taking the row lock so concurrent instances share a window.
        if (!credential || credential.revokedAt) throw new ApiError("INVALID_API_KEY");
        const {
          rows: [{ milliseconds }],
        } = await tx.execute<{ milliseconds: string }>(
          sql`select floor(extract(epoch from statement_timestamp()) * 1000)::text as milliseconds`,
        );
        const now = new Date(Number(milliseconds));
        if (credential.expiresAt <= now) throw new ApiError("INVALID_API_KEY");
        if (credential.scope !== draftCreationScope) throw new ApiError("INSUFFICIENT_SCOPE");

        await tx
          .update(apiCredentials)
          .set(nextDraftAttempt(credential.windowStartedAt, credential.attempts, now))
          .where(eq(apiCredentials.id, credential.id));
      }),
    );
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
