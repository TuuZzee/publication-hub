import { McpServer } from "@modelcontextprotocol/server";
import {
  CreateDraftSchema,
  DraftPostSchema,
  publishedTools,
  safeMcpInput,
} from "@publication-hub/contracts";
import { PublishingApi } from "./api-client.js";
import type { McpConfig } from "./config.js";
import { toolResult } from "./errors.js";

export function createMcpServer(config: McpConfig) {
  const server = new McpServer(
    { name: "publishing-hub", version: "0.1.0" },
    { logger: {}, maxToolInputElements: 32 },
  );
  const api = new PublishingApi(config);

  server.registerTool("list_posts", publishedTools.list_posts, (input, { mcpReq: { signal } }) =>
    toolResult(
      () => api.listPosts(input, signal),
      ({ data, pagination }) => {
        const items = data.map(({ title, slug }) => `- ${title} (${slug})`);
        return [
          `Page ${pagination.page}. ${pagination.total} published posts in total.`,
          ...items,
        ].join("\n");
      },
    ),
  );

  server.registerTool("get_post", publishedTools.get_post, ({ slug }, { mcpReq: { signal } }) =>
    toolResult(
      () => api.getPost(slug, signal),
      ({ title, body }) => `${title}\n\n${body}`,
    ),
  );

  server.registerTool(
    "create_draft",
    {
      description:
        "Create an unpublished draft using the configured draft credential. Request user approval for this write when supported. Publication requires an administrator.",
      inputSchema: safeMcpInput(CreateDraftSchema),
      outputSchema: DraftPostSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    (input, { mcpReq: { signal } }) =>
      toolResult(
        () => api.createDraft(input, signal),
        ({ id, slug }) => `Created draft ${slug} (${id}).`,
      ),
  );

  return server;
}
