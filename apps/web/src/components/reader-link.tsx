"use client";

import Link, { useLinkStatus } from "next/link";
import { LoadingStatus } from "@/components/loading-status";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

function NavigationStatus() {
  const { pending } = useLinkStatus();
  return pending ? createPortal(<LoadingStatus floating />, document.body) : null;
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
