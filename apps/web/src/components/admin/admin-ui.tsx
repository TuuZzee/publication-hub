"use client";

import { AdminLink } from "@/components/admin/admin-link";
import type { ApiValidationIssue, PostStatus } from "@publication-hub/contracts";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { localizedApiError } from "@/i18n/errors";
import { isLocale } from "@/i18n/messages";
import { signOut } from "@/lib/admin-client";
import type { AdminFailure } from "@/lib/admin-response";

export const adminAction =
  "inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:brightness-90";
export const adminLink = "font-semibold text-primary underline underline-offset-4";
export const fieldControl =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-foreground read-only:bg-muted aria-invalid:border-primary";

export function AdminText({ name }: { name: "newPost" | "invalidPage" | "loading" }) {
  return useTranslations("admin")(name);
}

export function AdminHeading({
  name,
}: {
  name: "posts" | "login" | "newPost" | "edit" | "view" | "missing";
}) {
  const t = useTranslations("admin");
  return <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t(name)}</h1>;
}

export function StatusBadge({ status }: { status: PostStatus }) {
  const t = useTranslations("admin");
  return (
    <span
      className={`inline-flex w-fit rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-semibold ${status === "published" ? "text-primary" : "text-muted-foreground"}`}
    >
      {t(status)}
    </span>
  );
}

export function AdminError({ error, reload }: { error: AdminFailure; reload?: () => void }) {
  const t = useTranslations("admin");
  const locale = useLocale();
  const message =
    error.code === "POST_STATE_CONFLICT"
      ? t("conflict")
      : localizedApiError(isLocale(locale) ? locale : "en", error.code);
  return (
    <div className="space-y-3 rounded-md border border-primary bg-card p-4">
      <p role="alert">{message}</p>
      {error.code === "AUTH_REQUIRED" && (
        <AdminLink href="/admin/login" className={adminLink}>
          {t("signIn")}
        </AdminLink>
      )}
      {error.code === "POST_NOT_FOUND" && (
        <AdminLink href="/admin/posts" className={adminLink}>
          {t("back")}
        </AdminLink>
      )}
      {error.code === "CSRF_INVALID" && (
        <Button onClick={reload ?? (() => window.location.reload())}>{t("refresh")}</Button>
      )}
      {error.code === "POST_STATE_CONFLICT" && reload && (
        <Button onClick={reload}>{t("reload")}</Button>
      )}
    </div>
  );
}

export function AdminReadError({ error }: { error: AdminFailure }) {
  const t = useTranslations("admin");
  return (
    <div className="space-y-4">
      <AdminError error={error} />
      {error.code !== "AUTH_REQUIRED" && error.code !== "POST_NOT_FOUND" && (
        <Button onClick={() => window.location.reload()}>{t("retry")}</Button>
      )}
    </div>
  );
}

export function AdminNavigation() {
  const t = useTranslations("admin");
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<AdminFailure>();
  async function logout() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(undefined);
    try {
      const result = await signOut();
      if (result.ok || result.code === "AUTH_REQUIRED") {
        window.location.replace("/admin/login");
        return;
      }
      setError(result);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-4 border-b border-border pb-4">
        <AdminLink href="/admin/posts" className={adminLink}>
          {t("back")}
        </AdminLink>
        <Button disabled={pending} onClick={() => void logout()}>
          {t(pending ? "pending" : "signOut")}
        </Button>
      </div>
      {error && <AdminError error={error} />}
    </div>
  );
}

type FieldName = "email" | "password" | "title" | "slug" | "summary" | "body";

export function AdminField({
  name,
  error,
  hint,
  children,
}: {
  name: FieldName;
  error?: AdminFailure;
  hint?: string;
  children: (attributes: {
    id: string;
    "aria-invalid"?: true;
    "aria-describedby"?: string;
  }) => ReactNode;
}) {
  const t = useTranslations("admin");
  const locale = useLocale();
  const issue: ApiValidationIssue["code"] | undefined = error?.issues?.find(
    (item) => item.field === name,
  )?.code;
  const conflict = name === "slug" && error?.code === "SLUG_CONFLICT";
  const message = issue
    ? t(`issues.${issue}`)
    : conflict
      ? localizedApiError(isLocale(locale) ? locale : "en", "SLUG_CONFLICT")
      : undefined;
  const description = [hint && `${name}-hint`, message && `${name}-error`]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="grid gap-1.5">
      <label htmlFor={name} className="text-sm font-semibold">
        {t(`fields.${name}`)}
      </label>
      {children({
        id: name,
        "aria-invalid": message ? true : undefined,
        "aria-describedby": description || undefined,
      })}
      {hint && (
        <p id={`${name}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {message && (
        <p id={`${name}-error`} className="text-sm font-medium text-primary">
          {message}
        </p>
      )}
    </div>
  );
}
