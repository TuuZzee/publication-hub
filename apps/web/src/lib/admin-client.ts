import {
  ApiCredentialIdSchema,
  ApiCredentialListSchema,
  CreateApiCredentialSchema,
  IssuedApiCredentialSchema,
  AuthenticatedSessionSchema,
  LoginSchema,
  PostIdSchema,
  PostSchema,
  PostTimestampSchema,
  REQUEST_CLIENT_HEADER,
  SessionStatusSchema,
  type CreateDraft,
  type Pagination,
  type Post,
  type UpdateDraft,
} from "@publication-hub/contracts";
import { adminFailure, readAdminResponse, type AdminResult } from "./admin-response";
import { validationFailure } from "./admin-form";

type BrowserPath =
  | "/api/auth/login"
  | "/api/auth/logout"
  | "/api/auth/session"
  | `/api/admin/integrations/credentials${"" | `?${string}` | `/${string}/revoke`}`
  | "/api/admin/posts"
  | `/api/admin/posts/${string}`;

function browserRequest(path: BrowserPath, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set(REQUEST_CLIENT_HEADER, "web-browser");
  return fetch(path, {
    ...init,
    headers,
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });
}

export async function signIn(input: unknown): Promise<AdminResult<void>> {
  const parsed = LoginSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const response = await readAdminResponse(
    () =>
      browserRequest("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      }),
    200,
    AuthenticatedSessionSchema,
  );
  return response.ok ? { ok: true, data: undefined } : response;
}

export type PostRevision = Pick<Post, "id" | "updatedAt">;

function mutationHeaders(token: string, revision?: PostRevision) {
  return {
    "X-CSRF-Token": token,
    ...(revision && { "X-Expected-Updated-At": revision.updatedAt }),
  };
}

function readBrowserSession() {
  return readAdminResponse(() => browserRequest("/api/auth/session"), 200, SessionStatusSchema);
}

export async function readAdministratorEmail() {
  const result = await readBrowserSession();
  if (!result.ok) return result;
  return {
    ok: true,
    data: result.data.authenticated ? result.data.administrator.email : undefined,
  } as const;
}

async function withSession<T>(run: (csrf: string) => Promise<AdminResult<T>>) {
  const result = await readBrowserSession();
  if (!result.ok) return result;
  if (!result.data.authenticated) return adminFailure("AUTH_REQUIRED");
  return run(result.data.csrfToken);
}

export function signOut() {
  return withSession((csrf) =>
    readAdminResponse(
      () => browserRequest("/api/auth/logout", { method: "POST", headers: mutationHeaders(csrf) }),
      204,
    ),
  );
}

export function createAdminDraft(draft: CreateDraft) {
  return withSession(async (csrf) => {
    const result = await readAdminResponse(
      () =>
        browserRequest("/api/admin/posts", {
          method: "POST",
          headers: { ...mutationHeaders(csrf), "Content-Type": "application/json" },
          body: JSON.stringify(draft),
        }),
      201,
      PostSchema,
    );
    return result.ok && (result.data.status !== "draft" || result.data.slug !== draft.slug)
      ? adminFailure("INTERNAL_ERROR")
      : result;
  });
}

export type PostAction = "save" | "publish" | "unpublish" | "delete";

export async function mutateAdminPost(
  revision: PostRevision,
  action: { kind: "save"; changes: UpdateDraft } | { kind: Exclude<PostAction, "save"> },
): Promise<AdminResult<Post | undefined>> {
  if (
    !PostIdSchema.safeParse(revision.id).success ||
    !PostTimestampSchema.safeParse(revision.updatedAt).success
  ) {
    return adminFailure("VALIDATION_FAILED");
  }
  return withSession<Post | undefined>(async (csrf) => {
    const base = `/api/admin/posts/${revision.id}` as const;
    const headers = mutationHeaders(csrf, revision);
    if (action.kind === "delete") {
      return readAdminResponse(() => browserRequest(base, { method: "DELETE", headers }), 204);
    }
    const result = await readAdminResponse(
      () =>
        action.kind === "save"
          ? browserRequest(base, {
              method: "PATCH",
              headers: { ...headers, "Content-Type": "application/json" },
              body: JSON.stringify(action.changes),
            })
          : browserRequest(`${base}/${action.kind}`, { method: "POST", headers }),
      200,
      PostSchema,
    );
    if (
      result.ok &&
      (result.data.id !== revision.id ||
        result.data.status !== (action.kind === "publish" ? "published" : "draft"))
    ) {
      return adminFailure("INTERNAL_ERROR");
    }
    return result;
  });
}

const credentialPath = "/api/admin/integrations/credentials";

export function readBrowserCredentials({ page, limit }: Pagination) {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  return readAdminResponse(
    () => browserRequest(`${credentialPath}?${query}`),
    200,
    ApiCredentialListSchema,
  );
}

export async function issueCredential(input: unknown) {
  const parsed = CreateApiCredentialSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  return withSession((csrf) =>
    readAdminResponse(
      () =>
        browserRequest(credentialPath, {
          method: "POST",
          headers: { ...mutationHeaders(csrf), "Content-Type": "application/json" },
          body: JSON.stringify(parsed.data),
        }),
      201,
      IssuedApiCredentialSchema,
    ),
  );
}

export async function revokeCredential(id: string) {
  if (!ApiCredentialIdSchema.safeParse(id).success) return adminFailure("VALIDATION_FAILED");
  return withSession((csrf) =>
    readAdminResponse(
      () =>
        browserRequest(`${credentialPath}/${encodeURIComponent(id)}/revoke`, {
          method: "POST",
          headers: mutationHeaders(csrf),
        }),
      204,
    ),
  );
}
