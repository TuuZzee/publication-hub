"use client";

import Link, { useLinkStatus } from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

function NavigationStatus() {
  const { pending } = useLinkStatus();
  const t = useTranslations("reader");
  if (!pending) return null;
  return createPortal(
    <span
      role="status"
      className="pointer-events-none fixed end-5 bottom-5 z-10 rounded-md border border-input bg-card px-3 py-2 text-sm font-medium text-card-foreground"
    >
      {t("loading")}
    </span>,
    document.body,
  );
}

export function ReaderLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} prefetch={false} className={className}>
      {children}
      <NavigationStatus />
    </Link>
  );
}
