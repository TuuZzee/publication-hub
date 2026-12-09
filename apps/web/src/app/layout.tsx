import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { ReaderThemeProvider } from "@/components/theme-provider";
import { LocaleProvider } from "@/i18n/locale-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Publishing Hub", template: "%s | Publishing Hub" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // next-themes sets the root theme and color scheme before React hydrates.
    <html lang="en" suppressHydrationWarning>
      <body>
        <ReaderThemeProvider>
          <LocaleProvider>
            <SiteHeader />
            <main id="main-content" tabIndex={-1}>
              {children}
            </main>
          </LocaleProvider>
        </ReaderThemeProvider>
      </body>
    </html>
  );
}
