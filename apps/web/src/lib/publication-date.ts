import type { Locale } from "../i18n/messages";

export function formatPublicationDate(locale: Locale, timestamp: string) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(timestamp));
}
