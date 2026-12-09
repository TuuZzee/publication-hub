import { z } from "zod";

export const AdminEmailSchema = z
  .email()
  .max(254)
  .regex(/^[^A-Z]+$/);
export const AdminEmailInputSchema = z
  .string()
  .max(254)
  .trim()
  .toLowerCase()
  .pipe(AdminEmailSchema);
export const AdminUserSchema = z.strictObject({
  id: z.uuid(),
  email: AdminEmailSchema,
});
export type AdminUser = z.infer<typeof AdminUserSchema>;

export const LoginSchema = z.strictObject({
  email: AdminEmailInputSchema,
  password: z.string().min(1).max(128),
});
export type Login = z.infer<typeof LoginSchema>;

export const CsrfTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const AuthenticatedSessionSchema = z.strictObject({
  authenticated: z.literal(true),
  administrator: AdminUserSchema,
  csrfToken: CsrfTokenSchema,
});
export type AuthenticatedSession = z.infer<typeof AuthenticatedSessionSchema>;

export const SessionStatusSchema = z.discriminatedUnion("authenticated", [
  z.strictObject({ authenticated: z.literal(false) }),
  AuthenticatedSessionSchema,
]);
export type SessionStatus = z.infer<typeof SessionStatusSchema>;
