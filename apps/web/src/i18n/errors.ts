import { ApiErrorCodeSchema, type ApiErrorCode } from "@publication-hub/contracts";

const errors = {
  en: {
    VALIDATION_FAILED: "Check the information you entered.",
    REQUEST_REJECTED: "The request could not be processed.",
    AUTH_REQUIRED: "Sign in to continue.",
    INVALID_CREDENTIALS: "The sign-in details are incorrect.",
    INVALID_API_KEY: "The API key is invalid.",
    CSRF_INVALID: "Refresh the page and try again.",
    FORBIDDEN: "You don't have permission to do that.",
    INSUFFICIENT_SCOPE: "This credential doesn't allow that action.",
    POST_NOT_FOUND: "This post could not be found.",
    NOT_FOUND: "The requested resource could not be found.",
    SLUG_CONFLICT: "That post URL is already in use.",
    CONFLICT: "The request conflicts with the current state.",
    POST_STATE_CONFLICT: "This post cannot be changed in its current state.",
    RATE_LIMITED: "Too many attempts. Try again in a moment.",
    INTERNAL_ERROR: "Something went wrong. Try again.",
    SERVICE_UNAVAILABLE: "The service is temporarily unavailable. Try again later.",
  },
  ko: {
    VALIDATION_FAILED: "입력한 내용을 확인해 주세요.",
    REQUEST_REJECTED: "요청을 처리할 수 없습니다.",
    AUTH_REQUIRED: "계속하려면 로그인해 주세요.",
    INVALID_CREDENTIALS: "로그인 정보가 올바르지 않습니다.",
    INVALID_API_KEY: "API 키가 올바르지 않습니다.",
    CSRF_INVALID: "페이지를 새로고침한 후 다시 시도해 주세요.",
    FORBIDDEN: "이 작업을 수행할 권한이 없습니다.",
    INSUFFICIENT_SCOPE: "이 인증 정보로는 해당 작업을 수행할 수 없습니다.",
    POST_NOT_FOUND: "게시글을 찾을 수 없습니다.",
    NOT_FOUND: "요청한 항목을 찾을 수 없습니다.",
    SLUG_CONFLICT: "이미 사용 중인 게시글 URL입니다.",
    CONFLICT: "현재 상태에서는 이 요청을 처리할 수 없습니다.",
    POST_STATE_CONFLICT: "현재 상태에서는 이 게시글을 변경할 수 없습니다.",
    RATE_LIMITED: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
    INTERNAL_ERROR: "오류가 발생했습니다. 다시 시도해 주세요.",
    SERVICE_UNAVAILABLE: "서비스를 일시적으로 이용할 수 없습니다. 나중에 다시 시도해 주세요.",
  },
} satisfies Record<"en" | "ko", Record<ApiErrorCode, string>>;

export function localizedApiError(locale: keyof typeof errors, code: unknown): string {
  const parsed = ApiErrorCodeSchema.safeParse(code);
  return errors[locale][parsed.success ? parsed.data : "INTERNAL_ERROR"];
}
