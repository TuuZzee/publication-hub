import { expect, it } from "vitest";
import { messages, resolveLocale } from "../i18n/messages";
import { markdownUrl } from "./markdown-url";
import { lastPage, paginationHref, readPagination } from "./pagination";
import { formatPublicationDate } from "./publication-date";
import { themePreference } from "./theme";

it("uses shared pagination defaults, validates limits, and produces bounded navigation URLs", () => {
  expect(readPagination({}).data).toEqual({ page: 1, limit: 10 });
  expect(readPagination({ page: "999999999", limit: "50" }).data).toEqual({
    page: 999_999_999,
    limit: 50,
  });
  for (const query of [
    { page: ["1", "2"] },
    { page: "01" },
    { page: "-1" },
    { page: "1000000000" },
    { limit: "51" },
    { limit: "" },
    { other: "1" },
  ]) {
    expect(readPagination(query).success).toBe(false);
  }
  expect(lastPage(0, 10)).toBe(1);
  expect(lastPage(21, 10)).toBe(3);
  expect(lastPage(1_000_000_000, 1)).toBe(999_999_999);
  expect(paginationHref(2, 3)).toBe("/?page=2&limit=3");
  expect(paginationHref(1, 3)).toBe("/?limit=3");
  expect(paginationHref(1, 10)).toBe("/");
});

it("formats UTC publication dates consistently for both languages", () => {
  const stamp = "2026-12-08T23:55:00.000Z";
  expect(formatPublicationDate("en", stamp)).toBe("December 8, 2026");
  expect(formatPublicationDate("ko", stamp)).toBe("2026년 12월 8일");
});

it("covers all public message keys and gives a supported saved locale highest precedence", () => {
  for (const section of ["site", "reader"] as const) {
    expect(Object.keys(messages.ko[section]).sort()).toEqual(
      Object.keys(messages.en[section]).sort(),
    );
    expect(Object.values(messages.ko[section]).every((value) => value.trim())).toBe(true);
  }
  expect(resolveLocale("en", ["ko-KR"])).toBe("en");
  expect(resolveLocale("ko-KR", ["ja-JP", "KO-kr", "en-US"])).toBe("ko");
  expect(resolveLocale(null, ["ja-JP"])).toBe("en");
});

it("accepts explicit theme preferences and falls back to the system", () => {
  expect(themePreference("light")).toBe("light");
  expect(themePreference("dark")).toBe("dark");
  expect(themePreference("system")).toBe("system");
  expect(themePreference("other")).toBe("system");
  expect(themePreference(undefined)).toBe("system");
});

it.each([
  "javascript:alert(1)",
  "jAvasCript:alert(1)",
  "java\tscript:alert(1)",
  " javascript:alert(1)",
  "%6Aavascript%3Aalert(1)",
  "%256Aavascript%253Aalert(1)",
  "vbscript:alert(1)",
  "data:text/html,unsafe",
  "//example.test",
  "\\example.test",
  "https://name:password@example.test",
])("rejects unsafe Markdown URL %s", (value) => {
  expect(markdownUrl(value, "href")).toBeUndefined();
  expect(markdownUrl(value, "src")).toBeUndefined();
});

it("allows standard local links and reads external images over HTTPS only", () => {
  for (const url of [
    "/posts/other",
    "../other",
    "#reference",
    "https://example.test",
    "http://example.test",
    "./chapter%20two",
  ]) {
    expect(markdownUrl(url, "href")).toBe(url);
  }
  expect(markdownUrl("http://example.test/image.png", "src")).toBeUndefined();
  expect(markdownUrl("https://example.test/image.png", "src")).toBe(
    "https://example.test/image.png",
  );
  expect(markdownUrl("/images/local.png", "src")).toBe("/images/local.png");
});
