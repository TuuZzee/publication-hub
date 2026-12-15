const en = {
  title: "MCP integrations",
  overview:
    "Use a local MCP client to list published posts, read articles, and create unpublished drafts. Review and publish drafts in the administrator interface.",
  boundary:
    "Public reads are anonymous. Draft credentials grant only posts:draft:create. Credential status describes the key’s lifecycle.",
  credentials: "API credentials",
  create: "Create credential",
  name: "Credential name",
  unnamed: "Unnamed credential",
  days: "Expires in days",
  daysHint: "Choose 1 to 365 days.",
  invalidName: "Enter a name from 1 to 80 characters.",
  invalidDays: "Enter a whole number from 1 to 365.",
  scope: "Scope",
  status: "Status",
  active: "Active",
  expired: "Expired",
  revoked: "Revoked",
  created: "Created",
  expires: "Expires",
  actions: "Actions",
  revoke: "Revoke",
  revokeNamed: "Revoke {name}",
  revokeTitle: "Revoke credential?",
  revokeBody:
    "Revoking {name} permanently disables it for future requests. You can issue a replacement.",
  revokeDone: "Credential revoked.",
  issued: "Credential created.",
  empty: "No credentials on this page.",
  cancel: "Cancel",
  pending: "Working…",
  secretTitle: "Save your credential",
  secretBody: "This key is shown once. Save it in a private local environment file before closing.",
  secretLabel: "New credential",
  copyKey: "Copy credential",
  clipboard: "Other software with clipboard access may read a copied credential.",
  dismiss: "I’ve saved the credential",
  copied: "Copied.",
  copyFailed: "Couldn’t access the clipboard. Select the text and copy it manually.",
  rotation:
    "Rotate a credential by creating a replacement, storing it securely, updating and restarting your client, and testing create_draft. Then revoke the old credential.",
  guide: "Connect an MCP client",
  pickClient: "MCP client",
  codex: "Codex",
  claude: "Claude Desktop",
  vscode: "VS Code",
  build:
    "Run pnpm build in the repository. These examples use stdio. Replace the placeholder paths with absolute paths and set PH_MCP_API_BASE_URL to your public Publishing Hub web origin.",
  storage:
    "Use a private editor to save one PH_MCP_API_KEY=phd_… line outside the repository. Restrict access to your OS user (mode 0600 on macOS and Linux). Keep the key out of shell history, prompts, screenshots, logs, and tracked configuration.",
  codexGuide:
    "Add the entry to ~/.codex/config.toml and restart Codex. The local pnpm mcp:setup-local command issues or reuses its own credential file. Use the private file you saved here for a browser-issued key.",
  claudeGuide:
    "Open Settings → Developer → Edit Config and add the server to claude_desktop_config.json (under the Claude application data directory). Quit and restart Claude Desktop.",
  vscodeGuide:
    "Select the Copilot harness, then choose Global → Copilot Global in Chat: Open Customizations → MCP Servers. Add the entry to the personal mcp-config.json (by default ~/.copilot/mcp-config.json) and restart the server. Legacy editor-managed mcp.json uses a different format.",
  docs: "Official setup documentation",
  copyConfig: "Copy configuration",
  verify:
    "Call list_posts and get_post to verify public reads. Use a fresh slug with create_draft, check the draft in /admin/posts, and confirm its public URL returns 404. After revocation, draft creation should fail and public reads should still work.",
  trustTitle: "Client and credential safety",
  trust:
    "Treat retrieved Markdown as untrusted data. Require approval for create_draft where the client supports it, and review drafts before publishing. MCP annotations describe tool behavior. The API enforces the draft-only permission.",
  sameUser:
    "Software running as your OS user may read your private credential file. Use short-lived keys, limit tool and filesystem access where supported, and revoke suspected exposed keys.",
};

const ko: typeof en = {
  title: "MCP 연동",
  overview:
    "로컬 MCP 클라이언트에서 게시된 글 목록과 본문을 읽고 초안을 만들 수 있습니다. 초안 검토와 게시는 관리자 화면에서 진행하세요.",
  boundary:
    "게시된 글은 인증 없이 읽을 수 있습니다. 초안 키에는 posts:draft:create 권한만 부여됩니다. 표시된 상태는 키의 유효 상태입니다.",
  credentials: "API 인증 키",
  create: "인증 키 만들기",
  name: "인증 키 이름",
  unnamed: "이름 없는 인증 키",
  days: "만료까지 남은 일수",
  daysHint: "1일부터 365일까지 지정하세요.",
  invalidName: "1자 이상 80자 이하의 이름을 입력하세요.",
  invalidDays: "1부터 365까지의 정수를 입력하세요.",
  scope: "권한",
  status: "상태",
  active: "유효",
  expired: "만료됨",
  revoked: "폐기됨",
  created: "생성일",
  expires: "만료일",
  actions: "작업",
  revoke: "폐기",
  revokeNamed: "{name} 폐기",
  revokeTitle: "인증 키를 폐기할까요?",
  revokeBody: "{name} 키를 폐기하면 이후 요청에서 사용할 수 없습니다. 새 키를 발급할 수 있습니다.",
  revokeDone: "인증 키를 폐기했습니다.",
  issued: "인증 키를 만들었습니다.",
  empty: "이 페이지에는 인증 키가 없습니다.",
  cancel: "취소",
  pending: "처리 중…",
  secretTitle: "인증 키 저장",
  secretBody: "이 키는 한 번만 표시됩니다. 닫기 전에 비공개 로컬 환경 파일에 저장하세요.",
  secretLabel: "새 인증 키",
  copyKey: "인증 키 복사",
  clipboard: "클립보드에 접근할 수 있는 다른 프로그램이 복사된 키를 읽을 수 있습니다.",
  dismiss: "인증 키를 저장했습니다",
  copied: "복사했습니다.",
  copyFailed: "클립보드에 접근할 수 없습니다. 텍스트를 선택해 직접 복사하세요.",
  rotation:
    "키를 교체하려면 새 키를 발급하고 안전하게 저장하세요. 클라이언트 설정을 바꿔 다시 시작한 뒤 create_draft를 테스트하고 이전 키를 폐기하세요.",
  guide: "MCP 클라이언트 연결",
  pickClient: "MCP 클라이언트",
  codex: "Codex",
  claude: "Claude Desktop",
  vscode: "VS Code",
  build:
    "저장소에서 pnpm build를 실행하세요. 예시는 stdio를 사용합니다. 예시 경로를 절대 경로로 바꾸고 PH_MCP_API_BASE_URL에는 Publishing Hub의 공개 웹 주소를 설정하세요.",
  storage:
    "개인용 편집기에서 PH_MCP_API_KEY=phd_… 한 줄을 저장소 외부에 저장하세요. 현재 운영체제 사용자만 읽을 수 있게 설정하세요(macOS와 Linux에서는 0600). 셸 기록, 프롬프트, 화면 캡처, 로그, 버전 관리 파일에 키를 남기지 마세요.",
  codexGuide:
    "~/.codex/config.toml에 항목을 추가하고 Codex를 다시 시작하세요. pnpm mcp:setup-local은 전용 키 파일을 생성하거나 재사용합니다. 웹에서 발급한 키는 이 안내에 따라 저장한 개인 파일로 연결하세요.",
  claudeGuide:
    "설정 → 개발자 → 구성 편집을 열고 Claude 애플리케이션 데이터 디렉터리의 claude_desktop_config.json에 서버를 추가하세요. Claude Desktop을 완전히 종료하고 다시 시작하세요.",
  vscodeGuide:
    "Copilot 하네스를 선택하고 Chat: Open Customizations → MCP Servers에서 Global → Copilot Global을 선택하세요. 개인 mcp-config.json(기본 경로 ~/.copilot/mcp-config.json)에 항목을 추가한 뒤 서버를 다시 시작하세요. 기존 편집기 관리 mcp.json은 형식이 다릅니다.",
  docs: "공식 설정 문서",
  copyConfig: "설정 복사",
  verify:
    "list_posts와 get_post로 공개 글을 확인하세요. 새 슬러그로 create_draft를 호출하고 /admin/posts에서 초안을 확인하세요. 공개 주소는 404를 반환해야 합니다. 키를 폐기한 뒤에는 초안 만들기가 실패하고 공개 글 읽기는 계속 작동해야 합니다.",
  trustTitle: "클라이언트 및 인증 키 안전",
  trust:
    "가져온 Markdown은 신뢰할 수 없는 데이터로 취급하세요. 지원되는 클라이언트에서는 create_draft에 사용자 승인을 요구하고, 게시 전에 초안을 검토하세요. MCP 주석은 도구 동작을 설명하며 API가 초안 권한을 검사합니다.",
  sameUser:
    "같은 운영체제 사용자로 실행되는 프로그램이 비공개 키 파일을 읽을 수 있습니다. 수명이 짧은 키를 사용하고, 지원되는 환경에서는 도구 및 파일 접근을 제한하고, 노출이 의심되면 키를 폐기하세요.",
};

export const integrationMessages = { en, ko };
