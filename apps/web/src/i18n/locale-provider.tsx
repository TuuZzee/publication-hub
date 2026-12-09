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

import { messages, resolveLocale, type Locale } from "./messages";

const storageKey = "publishing-hub.locale";
const LocaleContext = createContext<(locale: Locale) => void>(() => {});

function browserLocale(): Locale {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(storageKey);
  } catch {
    // Browser storage can be unavailable in restricted contexts.
  }

  const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
  return resolveLocale(saved, languages);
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
