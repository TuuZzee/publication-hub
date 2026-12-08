import { API_ERROR_CODES } from "@publication-hub/contracts";
import { expect, it } from "vitest";
import { localizedApiError } from "./errors";

it.each(API_ERROR_CODES)("translates %s for both supported locales", (code) => {
  expect(localizedApiError("en", code)).toMatch(/[A-Za-z]/);
  expect(localizedApiError("ko", code)).toMatch(/[가-힣]/);
});

it("uses a localized fallback for unrecognized data", () => {
  for (const locale of ["en", "ko"] as const) {
    expect(localizedApiError(locale, "PRIVATE_SERVER_TEXT")).toBe(
      localizedApiError(locale, "INTERNAL_ERROR"),
    );
    expect(localizedApiError(locale, { message: "PRIVATE_SERVER_TEXT" })).toBe(
      localizedApiError(locale, "INTERNAL_ERROR"),
    );
  }
});
