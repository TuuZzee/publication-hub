"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";

export function ReaderThemeProvider({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="data-theme" storageKey="publishing-hub.theme" defaultTheme="system">
      {children}
    </ThemeProvider>
  );
}
