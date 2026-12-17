import { integrationMessages } from "./integration-messages";
import { adminMessages } from "./admin-messages";

const en = {
  admin: adminMessages.en,
  integrations: integrationMessages.en,
  site: {
    home: "Publishing Hub",
    portfolio: "Portfolio",
    repository: "GitHub",
    skip: "Skip to content",
    language: "Language",
    languageSelection: "{code} Language",
    theme: "Theme",
    system: "System",
    light: "Light",
    dark: "Dark",
  },
  reader: {
    heading: "Recent posts",
    published: "Published {date}",
    back: "All posts",
    loading: "Loading…",
    slowLoading: "Still loading… The server is looking for its reading glasses.",
    emptyTitle: "No posts yet",
    emptyBody: "Published articles will appear here.",
    invalidTitle: "Invalid page address",
    invalidBody: "Open the post list to start again.",
    beyondTitle: "That page is out of range",
    beyondBody: "The latest posts are on the first page.",
    missingTitle: "Page not found",
    missingBody: "The page may have moved or is no longer available.",
    errorTitle: "The reader couldn’t load",
    retry: "Try again",
    pagination: "Post pages",
    position: "Page {page} of {total}",
    previous: "Previous",
    next: "Next",
  },
};

const ko: typeof en = {
  admin: adminMessages.ko,
  integrations: integrationMessages.ko,
  site: {
    home: "Publishing Hub",
    portfolio: "포트폴리오",
    repository: "GitHub 저장소",
    skip: "본문으로 건너뛰기",
    language: "언어",
    languageSelection: "{code} 언어",
    theme: "테마",
    system: "시스템",
    light: "라이트",
    dark: "다크",
  },
  reader: {
    heading: "최근 게시물",
    published: "{date}에 게시",
    back: "모든 게시물",
    loading: "불러오는 중…",
    slowLoading: "아직 불러오는 중이에요… 서버가 돋보기를 찾고 있어요.",
    emptyTitle: "아직 게시물이 없습니다",
    emptyBody: "게시된 글이 여기에 표시됩니다.",
    invalidTitle: "잘못된 페이지 주소",
    invalidBody: "게시물 목록에서 다시 시작해 주세요.",
    beyondTitle: "해당 페이지가 없습니다",
    beyondBody: "첫 페이지에서 최신 게시물을 볼 수 있습니다.",
    missingTitle: "페이지를 찾을 수 없습니다",
    missingBody: "페이지가 이동했거나 더 이상 제공되지 않습니다.",
    errorTitle: "게시물을 불러오지 못했습니다",
    retry: "다시 시도",
    pagination: "게시물 페이지",
    position: "{total}페이지 중 {page}페이지",
    previous: "이전",
    next: "다음",
  },
};

export const messages = { en, ko };
export type Locale = keyof typeof messages;

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "ko";
}

export function resolveLocale(saved: unknown, languages: readonly string[]): Locale {
  if (isLocale(saved)) return saved;
  for (const language of languages) {
    const code = language.toLowerCase().split("-")[0];
    if (isLocale(code)) return code;
  }
  return "en";
}
