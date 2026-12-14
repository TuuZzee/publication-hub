"use client";

import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { AccountMenu } from "@/components/admin/account-menu";
import { AdminLink } from "@/components/admin/admin-link";
import { ReaderLink } from "@/components/reader-link";
import { useSelectLocale } from "@/i18n/locale-provider";
import { themePreference, themePreferences } from "@/lib/theme";

const subscribe = () => () => {};
const languages = { en: "English", ko: "한국어" } as const;

const themeIcons = {
  system: "M4 4h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm8 12v4m-5 0h10",
  light:
    "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  dark: "M20.8 14a9 9 0 1 1-10.7-10.7A7 7 0 0 0 20.8 14Z",
};

function closeDropdown(
  dropdown: HTMLDetailsElement,
  restoreFocus = dropdown.contains(document.activeElement),
) {
  dropdown.open = false;
  if (restoreFocus) dropdown.querySelector("summary")?.focus();
}

export function SiteHeader() {
  const t = useTranslations("site");
  const HomeLink = usePathname().startsWith("/admin") ? AdminLink : ReaderLink;
  const locale = useLocale();
  const selectLocale = useSelectLocale();
  const { theme, setTheme } = useTheme();
  const controls = useRef<HTMLDivElement>(null);
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const preference = themePreference(hydrated ? theme : undefined);
  const languageCode = locale.toUpperCase();

  useEffect(() => {
    const openDropdown = () => controls.current?.querySelector<HTMLDetailsElement>("details[open]");

    function dismissOutside(event: MouseEvent) {
      const dropdown = openDropdown();
      if (dropdown && event.target instanceof Node && !dropdown.contains(event.target)) {
        closeDropdown(dropdown);
      }
    }

    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const dropdown = openDropdown();
      if (!dropdown) return;
      event.preventDefault();
      closeDropdown(dropdown);
    }

    document.addEventListener("click", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("click", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, []);

  return (
    <>
      <a href="#main-content" className="skip-link">
        {t("skip")}
      </a>
      <header className="border-b border-border">
        <div className="site-container flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4 sm:py-5">
          <HomeLink href="/" className="brand font-semibold tracking-tight">
            {t("home")}
          </HomeLink>
          <div ref={controls} className="ms-auto flex shrink-0 items-center gap-2">
            <details className="header-dropdown" name="reader-preferences">
              <summary aria-label={t("languageSelection", { code: languageCode })}>
                {languageCode}
              </summary>
              <div className="header-dropdown-panel" role="group" aria-label={t("language")}>
                {(Object.keys(languages) as (keyof typeof languages)[]).map((value) => (
                  <button
                    key={value}
                    type="button"
                    className="header-dropdown-option"
                    aria-pressed={locale === value}
                    lang={value}
                    onClick={({ currentTarget }) => {
                      selectLocale(value);
                      const dropdown = currentTarget.closest("details");
                      if (dropdown) closeDropdown(dropdown, true);
                    }}
                  >
                    {languages[value]}
                  </button>
                ))}
              </div>
            </details>
            <details className="header-dropdown" name="reader-preferences">
              <summary aria-label={t("theme")} aria-description={t(preference)}>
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
                  <path d={themeIcons[preference]} />
                </svg>
              </summary>
              <div className="header-dropdown-panel" role="group" aria-label={t("theme")}>
                {themePreferences.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className="header-dropdown-option"
                    aria-pressed={preference === value}
                    onClick={({ currentTarget }) => {
                      setTheme(value);
                      const dropdown = currentTarget.closest("details");
                      if (dropdown) closeDropdown(dropdown, true);
                    }}
                  >
                    {t(value)}
                  </button>
                ))}
              </div>
            </details>
            <AccountMenu />
          </div>
        </div>
      </header>
    </>
  );
}
