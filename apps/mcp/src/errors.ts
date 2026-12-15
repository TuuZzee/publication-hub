import type { ApiErrorCode } from "@publication-hub/contracts";

type McpErrorCode = ApiErrorCode | "API_UNREACHABLE" | "API_TIMEOUT" | "INVALID_API_RESPONSE";

const messages: Record<McpErrorCode, string> = {
  VALIDATION_FAILED: "Check the tool arguments.",
  REQUEST_REJECTED: "Publishing Hub rejected the request.",
  AUTH_REQUIRED: "Publishing Hub requires authentication for this request.",
  INVALID_CREDENTIALS: "Publishing Hub rejected the credentials.",
  INVALID_API_KEY: "Supply an active draft credential through PH_MCP_API_KEY.",
  CSRF_INVALID: "Publishing Hub rejected the request origin or CSRF token.",
  FORBIDDEN: "Publishing Hub denied access.",
  INSUFFICIENT_SCOPE: "The credential does not allow draft creation.",
  POST_NOT_FOUND: "The published article is unavailable.",
  NOT_FOUND: "The requested resource is unavailable.",
  SLUG_CONFLICT:
    "That slug is already in use. Choose another slug or check the administrator list.",
  CONFLICT: "The request conflicts with the current state.",
  POST_STATE_CONFLICT: "The post cannot be modified in its current state.",
  RATE_LIMITED: "Publishing Hub is rate limiting requests. Try again later.",
  INTERNAL_ERROR: "Publishing Hub could not complete the request.",
  SERVICE_UNAVAILABLE: "Publishing Hub is temporarily unavailable.",
  API_UNREACHABLE: "Could not reach the configured Publishing Hub web origin.",
  API_TIMEOUT: "Publishing Hub did not respond in time.",
  INVALID_API_RESPONSE: "Publishing Hub returned an unexpected response.",
};

export class McpToolError extends Error {
  constructor(
    readonly code: McpErrorCode,
    uncertain = false,
  ) {
    super(
      `${code}: ${messages[code]}${
        uncertain
          ? " The draft may have been saved. Check its slug in the administrator interface before retrying."
          : ""
      }`,
    );
  }
}

export async function toolResult<T extends Record<string, unknown>>(
  call: () => Promise<T>,
  text: (data: T) => string,
) {
  try {
    const structuredContent = await call();
    return {
      structuredContent,
      content: [{ type: "text" as const, text: text(structuredContent) }],
    };
  } catch (error) {
    const safe = error instanceof McpToolError ? error : new McpToolError("INTERNAL_ERROR");
    return { isError: true as const, content: [{ type: "text" as const, text: safe.message }] };
  }
}
