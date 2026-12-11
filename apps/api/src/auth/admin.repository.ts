import { Inject, Injectable } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { DatabaseService } from "../database/database.module.ts";
import { adminUsers } from "../database/schema.ts";
import { observeDatabase } from "../observability/database-logging.ts";

const identityFields = { id: adminUsers.id, email: adminUsers.email };

@Injectable()
export class AdminRepository {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async findCredentials(email: string) {
    return observeDatabase("auth.findCredentials", async () => {
      const [admin] = await this.database.db
        .select({ ...identityFields, passwordHash: adminUsers.passwordHash })
        .from(adminUsers)
        .where(eq(adminUsers.email, email));
      return admin;
    });
  }

  async findIdentity(id: string) {
    return observeDatabase("auth.validateSession", async () => {
      const [admin] = await this.database.db
        .select(identityFields)
        .from(adminUsers)
        .where(eq(adminUsers.id, id));
      return admin;
    });
  }

  /** Serialize provisioning across processes and against ordinary inserts. */
  async saveAdministrator(email: string, passwordHash: string, replace = false) {
    return observeDatabase("auth.provisionAdministrator", () =>
      this.database.db.transaction(
        async (tx) => {
          await tx.execute(sql`lock table ${adminUsers} in share row exclusive mode`);
          const [existing, extra] = await tx
            .select({ id: adminUsers.id })
            .from(adminUsers)
            .limit(2);
          if (extra || (existing && !replace)) return false;
          // Sessions revalidate the administrator ID on every protected request.
          if (existing) await tx.delete(adminUsers).where(eq(adminUsers.id, existing.id));
          await tx.insert(adminUsers).values({ email, passwordHash });
          return true;
        },
        { isolationLevel: "read committed" },
      ),
    );
  }
}
