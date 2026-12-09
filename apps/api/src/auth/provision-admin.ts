import { AdminEmailInputSchema } from "@publication-hub/contracts";
import { ConfigurationError } from "../config.ts";
import type { AdminRepository } from "./admin.repository.ts";
import { hashAdminPassword } from "./password.ts";

export async function provisionAdmin(
  repository: AdminRepository,
  email: unknown,
  password: string,
) {
  const normalized = AdminEmailInputSchema.safeParse(email);
  if (!normalized.success)
    throw new ConfigurationError("Provide a valid administrator email with --email.");
  const passwordHash = await hashAdminPassword(password);
  if (!(await repository.insertFirst(normalized.data, passwordHash))) {
    throw new ConfigurationError(
      "An administrator already exists. Provisioning leaves the existing account in place.",
    );
  }
}
