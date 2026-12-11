import {
  ApiErrorResponseSchema,
  type ApiErrorCode,
  type ApiValidationIssue,
} from "@publication-hub/contracts";

export type AdminFailure = { ok: false; code: ApiErrorCode; issues?: ApiValidationIssue[] };
export type AdminResult<T> = { ok: true; data: T } | AdminFailure;
type Schema<T> = { safeParse(value: unknown): { success: true; data: T } | { success: false } };

export function adminFailure(code: ApiErrorCode, issues?: ApiValidationIssue[]): AdminFailure {
  return issues?.length ? { ok: false, code, issues } : { ok: false, code };
}

export function readAdminResponse(
  request: () => Promise<Response>,
  status: 204,
): Promise<AdminResult<undefined>>;
export function readAdminResponse<T>(
  request: () => Promise<Response>,
  status: number,
  schema: Schema<T>,
): Promise<AdminResult<T>>;
export async function readAdminResponse<T>(
  request: () => Promise<Response>,
  status: number,
  schema?: Schema<T>,
): Promise<AdminResult<T | undefined>> {
  let response: Response;
  try {
    response = await request();
  } catch {
    return adminFailure("SERVICE_UNAVAILABLE");
  }

  if (response.status === 204 && status === 204) return { ok: true, data: undefined };
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return adminFailure(response.status === 503 ? "SERVICE_UNAVAILABLE" : "INTERNAL_ERROR");
  }
  if (response.status === status && schema) {
    const result = schema.safeParse(body);
    return result.success ? { ok: true, data: result.data } : adminFailure("INTERNAL_ERROR");
  }
  if (!response.ok) {
    const result = ApiErrorResponseSchema.safeParse(body);
    if (result.success) {
      const { error } = result.data;
      // A mismatched authentication error must not redirect an otherwise valid session.
      if (error.code === "AUTH_REQUIRED" && response.status !== 401)
        return adminFailure("INTERNAL_ERROR");
      return adminFailure(error.code, "issues" in error ? error.issues : undefined);
    }
  }
  return adminFailure("INTERNAL_ERROR");
}
