"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { AdminLink } from "./admin-link";
import { adminLink } from "./admin-ui";

export function AdminFrame({ children }: { children: ReactNode }) {
  const t = useTranslations("admin");
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Keep a restored back/forward snapshot hidden until the server checks the session again.
    function hide(event: PageTransitionEvent) {
      if (event.persisted && content.current) content.current.hidden = true;
    }
    function revalidate(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", revalidate);
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", revalidate);
    };
  }, []);

  return (
    <div ref={content} className="space-y-7">
      <AdminLink href="/admin/posts" className={adminLink}>
        {t("back")}
      </AdminLink>
      {children}
    </div>
  );
}
