"use client";

import { Spinner } from "@/components/ui/spinner";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { readAdministratorEmail, signOut } from "@/lib/admin-client";
import type { AdminFailure } from "@/lib/admin-response";
import { AdminLink } from "./admin-link";
import { allowDraftNavigation, hasUnsavedDraft } from "./draft-navigation";
import { AdminError } from "./admin-ui";

export function AccountMenu() {
  const t = useTranslations("admin");
  const pathname = usePathname();
  const busy = useRef(false);
  const [account, setAccount] = useState<string | "unavailable">();
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<AdminFailure>();

  useEffect(() => {
    let latest = 0;

    async function refresh() {
      const request = ++latest;
      const result = await readAdministratorEmail();
      if (request === latest) {
        setAccount((previous) => (result.ok ? result.data : previous && "unavailable"));
      }
    }

    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      latest++;
      window.removeEventListener("focus", refresh);
    };
  }, [pathname, retry]);

  async function logout() {
    if (busy.current || (hasUnsavedDraft() && !window.confirm(t("confirm.leave")))) return;
    busy.current = true;
    setPending(true);
    setError(undefined);
    try {
      const result = await signOut();
      if (result.ok || result.code === "AUTH_REQUIRED") {
        allowDraftNavigation();
        window.location.replace("/admin/login");
        return;
      }
      setError(result);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  if (!account) return null;
  const unavailable = account === "unavailable";

  return (
    <details className="header-dropdown" name="reader-preferences">
      <summary aria-label={t("account")}>
        <svg
          aria-hidden="true"
          focusable="false"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="8" r="3.5" />
          <path d="M4.5 20v-1a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5v1" />
        </svg>
      </summary>
      <div
        className="header-dropdown-panel w-[min(18rem,calc(100vw-2.5rem))]"
        role="group"
        aria-label={t("account")}
      >
        <p className="border-b border-border px-2 py-2 text-sm font-medium">
          {unavailable ? t("accountUnavailable") : account}
        </p>
        <AdminLink href="/admin/posts" className="header-dropdown-option">
          {t("posts")}
        </AdminLink>
        <AdminLink href="/admin/integrations/mcp" className="header-dropdown-option">
          {t("integrations")}
        </AdminLink>
        {unavailable ? (
          <button
            type="button"
            className="header-dropdown-option"
            onClick={() => setRetry((value) => value + 1)}
          >
            {t("retry")}
          </button>
        ) : (
          <button
            type="button"
            className="header-dropdown-option disabled:opacity-50"
            disabled={pending}
            onClick={() => void logout()}
          >
            {pending && <Spinner className="me-2" />}
            {t(pending ? "pending" : "signOut")}
          </button>
        )}
        {error && <AdminError error={error} />}
      </div>
    </details>
  );
}
