"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { adminLink, fieldControl } from "../admin-ui";

const args = [
  "--env-file=/absolute/private/path/publishing-hub.env",
  "/absolute/path/publication-hub/apps/mcp/dist/main.js",
];
const env = { PH_MCP_API_BASE_URL: "https://YOUR-PUBLISHING-HUB-HOST" };
const server = { command: "node", args, env };
const snippets = {
  codex: `[mcp_servers.publishing-hub]
command = "node"
args = ${JSON.stringify(args)}

[mcp_servers.publishing-hub.env]
PH_MCP_API_BASE_URL = "${env.PH_MCP_API_BASE_URL}"`,
  claude: JSON.stringify({ mcpServers: { "publishing-hub": server } }, null, 2),
  vscode: JSON.stringify(
    {
      mcpServers: {
        "publishing-hub": {
          type: "stdio",
          ...server,
          tools: ["list_posts", "get_post", "create_draft"],
        },
      },
    },
    null,
    2,
  ),
};
const documentation = {
  codex: "https://developers.openai.com/codex/mcp",
  claude: "https://modelcontextprotocol.io/docs/develop/connect-local-servers",
  vscode: "https://code.visualstudio.com/docs/agents/reference/mcp-configuration",
};

type Client = keyof typeof snippets;

export function SetupGuide() {
  const t = useTranslations("integrations");
  const [client, selectClient] = useState<Client>("codex");
  const [feedback, setFeedback] = useState<"copied" | "copyFailed">();
  async function copy() {
    try {
      await navigator.clipboard.writeText(snippets[client]);
      setFeedback("copied");
    } catch {
      setFeedback("copyFailed");
    }
  }

  return (
    <section aria-labelledby="mcp-guide" className="grid min-w-0 gap-4">
      <h2 id="mcp-guide" className="text-xl font-semibold">
        {t("guide")}
      </h2>
      <p>{t("build")}</p>
      <p>{t("storage")}</p>
      <div className="grid max-w-xs gap-2">
        <label htmlFor="mcp-client" className="font-semibold">
          {t("pickClient")}
        </label>
        <select
          id="mcp-client"
          className={fieldControl}
          value={client}
          onChange={(event) => {
            selectClient(event.target.value as Client);
            setFeedback(undefined);
          }}
        >
          <option value="codex">{t("codex")}</option>
          <option value="claude">{t("claude")}</option>
          <option value="vscode">{t("vscode")}</option>
        </select>
      </div>
      <p>{t(`${client}Guide`)}</p>
      <a className={adminLink} href={documentation[client]}>
        {t("docs")}
      </a>
      <pre className="min-w-0 whitespace-pre-wrap break-all rounded-md border border-border bg-card p-4 text-sm">
        <code>{snippets[client]}</code>
      </pre>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void copy()}>{t("copyConfig")}</Button>
        <span role="status">{feedback && t(feedback)}</span>
      </div>
      <p>{t("verify")}</p>
      <h3 className="text-lg font-semibold">{t("trustTitle")}</h3>
      <p>{t("trust")}</p>
      <p>{t("sameUser")}</p>
    </section>
  );
}
