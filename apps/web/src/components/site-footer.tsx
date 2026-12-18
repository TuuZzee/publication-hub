"use client";

import { useTranslations } from "next-intl";

const links = [
  {
    label: "portfolio",
    href: "https://tuuzzee.github.io/portfolio/",
    path: "M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M14 3h7v7M21 3 10 14",
  },
  {
    label: "repository",
    href: "https://github.com/TuuZzee/publication-hub",
    path: "M9 21v-3c0-1 .3-1.7 1-2.2C5.5 15.3 3 13.4 3 9.5c0-1.5.5-2.8 1.5-3.8C4.1 4.6 4.2 3.3 4.7 2c1.5 0 3 .7 4.2 1.5a13 13 0 0 1 6.2 0C16.3 2.7 17.8 2 19.3 2c.5 1.3.6 2.6.2 3.7A5.3 5.3 0 0 1 21 9.5c0 3.9-2.5 5.8-7 6.3.7.5 1 1.2 1 2.2v3M9 19c-5 1.5-4-3-7-3",
  },
] as const;

export function SiteFooter() {
  const t = useTranslations("site");
  return (
    <footer className="border-t border-border text-sm text-muted-foreground">
      <div className="site-container flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-4">
        <span>© Guillaume Becker</span>
        <div className="flex flex-wrap gap-x-5">
          {links.map(({ label, href, path }) => (
            <a
              key={label}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 font-medium"
            >
              <svg
                aria-hidden="true"
                className="size-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={path} />
              </svg>
              {t(label)}
            </a>
          ))}
        </div>
      </div>
    </footer>
  );
}
