import { AdminEmailInputSchema } from "@publication-hub/contracts";
import { ConfigurationError } from "../config.ts";
import type { AdminRepository } from "./admin.repository.ts";
import { hashAdminPassword } from "./password.ts";

export async function provisionAdmin(
  repository: AdminRepository,
  email: unknown,
  password: string,
  replace = false,
) {
  const normalized = AdminEmailInputSchema.safeParse(email);
  if (!normalized.success)
    throw new ConfigurationError("Provide a valid administrator email with --email.");
  const passwordHash = await hashAdminPassword(password);
  if (!(await repository.saveAdministrator(normalized.data, passwordHash, replace))) {
    throw new ConfigurationError(
      replace
        ? "Replacement requires at most one existing administrator."
        : "An administrator already exists. Provisioning leaves the existing account in place.",
    );
  }
}
