"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSelectLocale } from "./locale-provider";

export function HomeLanguage() {
  const t = useTranslations("home");
  const locale = useLocale();
  const selectLocale = useSelectLocale();
  return (
    <>
      <p>{t("welcome")}</p>
      <label>
        {t("language")}
        <select
          value={locale}
          onChange={(event) => selectLocale(event.target.value === "ko" ? "ko" : "en")}
        >
          <option value="en" lang="en">
            English
          </option>
          <option value="ko" lang="ko">
            한국어
          </option>
        </select>
      </label>
    </>
  );
}
