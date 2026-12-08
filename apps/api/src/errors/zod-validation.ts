import type { PipeTransform } from "@nestjs/common";
import { ApiValidationIssueSchema, type ApiValidationIssue } from "@publication-hub/contracts";
import { type ZodError, type ZodType } from "zod";

export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  private readonly schema: ZodType<T>;

  constructor(schema: ZodType<T>) {
    this.schema = schema;
  }

  transform(value: unknown): T {
    return this.schema.parse(value, { reportInput: true });
  }
}

function safeIssueCode(issue: ZodError["issues"][number]): ApiValidationIssue["code"] {
  switch (issue.code) {
    case "invalid_type":
      return "input" in issue && issue.input === undefined ? "REQUIRED" : "INVALID_TYPE";
    case "too_small":
      return issue.origin === "string" ? "TOO_SHORT" : "OUT_OF_RANGE";
    case "too_big":
      return issue.origin === "string" ? "TOO_LONG" : "OUT_OF_RANGE";
    default:
      return "INVALID_FORMAT";
  }
}

export function validationIssues(error: ZodError): ApiValidationIssue[] {
  const issues = new Map<ApiValidationIssue["field"], ApiValidationIssue>();
  for (const issue of error.issues) {
    if (issue.path.length !== 1) continue;
    const result = ApiValidationIssueSchema.safeParse({
      field: issue.path[0],
      code: safeIssueCode(issue),
    });
    if (result.success && !issues.has(result.data.field))
      issues.set(result.data.field, result.data);
  }
  return [...issues.values()];
}
