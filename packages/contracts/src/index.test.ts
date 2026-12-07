import { describe, expect, it } from "vitest";
import { ApiErrorResponseSchema, type ApiErrorResponse } from "./index.js";

const response: ApiErrorResponse = {
  error: {
    code: "POST_NOT_FOUND",
    message: "Post not found",
    requestId: "req_abc123",
  },
};

describe("ApiErrorResponseSchema", () => {
  it("accepts the shared error envelope", () => {
    expect(ApiErrorResponseSchema.parse(response)).toEqual(response);
  });

  it.each([
    { code: "UNKNOWN_CODE" },
    { message: " " },
    { requestId: undefined },
    { stack: "unexpected details" },
  ])("rejects invalid error fields %j", (fields) => {
    expect(
      ApiErrorResponseSchema.safeParse({ error: { ...response.error, ...fields } }).success,
    ).toBe(false);
  });
});
