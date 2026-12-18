import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminNavigationStatus } from "@/components/loading-status";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ReaderThemeProvider } from "@/components/theme-provider";
import { LocaleProvider } from "@/i18n/locale-provider";
import { publicOrigin, sharingMetadata, siteDescription, siteName } from "@/lib/site-metadata";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: publicOrigin(),
  title: { default: siteName, template: "%s | Publishing Hub" },
  ...sharingMetadata(siteName, siteDescription, "/"),
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // next-themes sets the root theme and color scheme before React hydrates.
    <html lang="en" suppressHydrationWarning>
      <body className="flex min-h-dvh flex-col">
        <ReaderThemeProvider>
          <LocaleProvider>
            <SiteHeader />
            <main className="grow" id="main-content" tabIndex={-1}>
              {children}
            </main>
            <SiteFooter />
            <AdminNavigationStatus />
          </LocaleProvider>
        </ReaderThemeProvider>
      </body>
    </html>
  );
}
