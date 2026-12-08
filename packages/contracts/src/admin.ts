import { z } from "zod";

export const AdminUserSchema = z.strictObject({
  id: z.uuid(),
  email: z
    .email()
    .max(254)
    .regex(/^[^A-Z]+$/),
});
export type AdminUser = z.infer<typeof AdminUserSchema>;
