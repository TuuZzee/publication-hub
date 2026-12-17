"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export function LoadingStatus({ floating = false }: { floating?: boolean }) {
  const t = useTranslations("reader");
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 2500);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <span
      role="status"
      className={cn(
        "flex items-center gap-2 text-sm font-medium",
        floating
          ? "pointer-events-none fixed end-5 bottom-5 z-10 max-w-[min(24rem,calc(100vw-2.5rem))] rounded-md border border-input bg-card px-3 py-2 text-card-foreground shadow-sm"
          : undefined,
      )}
    >
      <Spinner className="text-primary" />
      {t(slow ? "slowLoading" : "loading")}
    </span>
  );
}

// Observe full document requests without intercepting protected navigation.
export function AdminNavigationStatus() {
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const navigation = window.navigation;
    if (!navigation) return;
    const clear = () => setPending(false);
    function onNavigate(event: NavigateEvent) {
      if (!event.sourceElement?.matches("a[data-admin-link]") || event.hashChange) return;
      setPending(true);
      event.signal.addEventListener("abort", clear, { once: true });
    }
    navigation.addEventListener("navigate", onNavigate);
    window.addEventListener("pageshow", clear);
    return () => {
      navigation.removeEventListener("navigate", onNavigate);
      window.removeEventListener("pageshow", clear);
    };
  }, []);
  return pending ? <LoadingStatus floating /> : null;
}
