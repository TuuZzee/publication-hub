"use client";

import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "next-intl";
import { useRef, useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { signIn } from "@/lib/admin-client";
import type { AdminFailure } from "@/lib/admin-response";
import { AdminError, AdminField, fieldControl } from "./admin-ui";

import { useFormReady } from "./use-form-ready";

export function LoginForm() {
  const t = useTranslations("admin");
  const ready = useFormReady();
  const busy = useRef(false);
  const email = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<AdminFailure>();

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || busy.current) return;
    busy.current = true;
    setPending(true);
    setError(undefined);
    try {
      const result = await signIn({
        email: email.current?.value,
        password: password.current?.value,
      });
      if (result.ok) {
        if (password.current) password.current.value = "";
        window.location.replace("/admin/posts");
        return;
      }
      setError(result);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className="grid gap-5">
      {error && <AdminError error={error} />}
      <fieldset disabled={pending} className="grid gap-5">
        <AdminField name="email" error={error}>
          {(attributes) => (
            <input
              {...attributes}
              ref={email}
              className={fieldControl}
              type="email"
              autoComplete="username"
              required
            />
          )}
        </AdminField>
        <AdminField name="password" error={error}>
          {(attributes) => (
            <input
              {...attributes}
              ref={password}
              className={fieldControl}
              type="password"
              autoComplete="current-password"
              required
            />
          )}
        </AdminField>
        <div>
          <Button type="submit" disabled={!ready || pending}>
            {pending && <Spinner className="me-2" />}
            {t(pending ? "pending" : "signIn")}
          </Button>
        </div>
      </fieldset>
      <noscript>
        <p className="text-sm text-muted-foreground">{t("loginRequiresJavaScript")}</p>
      </noscript>
    </form>
  );
}
