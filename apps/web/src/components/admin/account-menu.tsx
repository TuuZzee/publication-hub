"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { readAdministratorEmail, signOut } from "@/lib/admin-client";
import type { AdminFailure } from "@/lib/admin-response";
import { AdminLink } from "./admin-link";
import { AdminError } from "./admin-ui";

export function AccountMenu() {
  const t = useTranslations("admin");
  const pathname = usePathname();
  const busy = useRef(false);
  const [email, setEmail] = useState<string>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<AdminFailure>();

  useEffect(() => {
    let latest = 0;

    async function refresh() {
      const request = ++latest;
      const administratorEmail = await readAdministratorEmail();
      if (request === latest) setEmail(administratorEmail);
    }

    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      latest++;
      window.removeEventListener("focus", refresh);
    };
  }, [pathname]);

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

  if (!email) return null;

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
        <p className="border-b border-border px-2 py-2 text-sm font-medium">{email}</p>
        <AdminLink href="/admin/posts" className="header-dropdown-option">
          {t("posts")}
        </AdminLink>
        <button
          type="button"
          className="header-dropdown-option disabled:opacity-50"
          disabled={pending}
          onClick={() => void logout()}
        >
          {t(pending ? "pending" : "signOut")}
        </button>
        {error && <AdminError error={error} />}
      </div>
    </details>
  );
}
