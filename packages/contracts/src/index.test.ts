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

  const issue = { field: "title", code: "REQUIRED" } as const;
  const validationError = {
    code: "VALIDATION_FAILED",
    message: "Invalid request",
    requestId: "req_example",
  } as const;

  it("accepts validation failures with and without safe issues", () => {
    expect(ApiErrorResponseSchema.parse({ error: validationError })).toEqual({
      error: validationError,
    });
    const withIssues: ApiErrorResponse = { error: { ...validationError, issues: [issue] } };
    expect(ApiErrorResponseSchema.parse(withIssues)).toEqual(withIssues);
  });

  it("rejects issues attached to non-validation errors or at the envelope root", () => {
    expect(
      ApiErrorResponseSchema.safeParse({ error: { ...response.error, issues: [issue] } }).success,
    ).toBe(false);
    expect(
      ApiErrorResponseSchema.safeParse({ error: validationError, issues: [issue] }).success,
    ).toBe(false);
  });

  it.each([
    { issues: [] },
    { issues: [{ field: "secret supplied as a key", code: "REQUIRED" }] },
    { issues: [{ field: "title", code: "unexpected exception" }] },
    { issues: [{ field: "password", code: "INVALID_FORMAT", value: "rejected input" }] },
    { issues: [{ field: "title", code: "REQUIRED", stack: "stack trace" }] },
    { issues: [{ field: "title" }] },
    { issues: [null] },
  ])("rejects unsafe validation issues (%#)", ({ issues }) => {
    expect(
      ApiErrorResponseSchema.safeParse({ error: { ...validationError, issues } }).success,
    ).toBe(false);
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
