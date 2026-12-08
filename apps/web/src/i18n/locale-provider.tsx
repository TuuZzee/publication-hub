"use client";

import { NextIntlClientProvider } from "next-intl";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

const messages = {
  en: { home: { welcome: "Welcome to Publishing Hub", language: "Language" } },
  ko: { home: { welcome: "퍼블리싱 허브에 오신 것을 환영합니다", language: "언어" } },
};

type Locale = keyof typeof messages;
const storageKey = "publishing-hub.locale";
const LocaleContext = createContext<(locale: Locale) => void>(() => {});

function browserLocale(): Locale {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === "en" || saved === "ko") return saved;
  } catch {
    // Browser storage can be unavailable in restricted contexts.
  }

  const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const language of languages) {
    const code = language?.toLowerCase().split("-")[0];
    if (code === "en" || code === "ko") return code;
  }
  return "en";
}

function subscribe(callback: () => void) {
  window.addEventListener("languagechange", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("languagechange", callback);
    window.removeEventListener("storage", callback);
  };
}

const initialLocale = (): Locale => "en";

export function LocaleProvider({ children }: { children: ReactNode }) {
  const detectedLocale = useSyncExternalStore(subscribe, browserLocale, initialLocale);
  const [manualLocale, setManualLocale] = useState<Locale>();
  const locale = manualLocale ?? detectedLocale;
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  function selectLocale(value: Locale) {
    setManualLocale(value);
    try {
      localStorage.setItem(storageKey, value);
    } catch {
      // The in-memory preference still applies to the current page.
    }
  }

  return (
    <LocaleContext.Provider value={selectLocale}>
      <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    </LocaleContext.Provider>
  );
}

export function useSelectLocale() {
  return useContext(LocaleContext);
}
