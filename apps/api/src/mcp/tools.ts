import { McpServer } from "@modelcontextprotocol/server";
import { publishedTools, safeMcpInput, CreateDraftSchema } from "@publication-hub/contracts";
import { z } from "zod";
import { ApiError } from "../errors/api-error.ts";
import type { PostsService } from "../posts/posts.service.ts";
import type { Probe } from "./probe.ts";

type Report = (result: "success" | "tool_error" | "input_rejected") => void;

// The SDK rejects invalid input before entering the tool callback.
function observeInput<T extends z.ZodType>(schema: Pick<T, "~standard">, report: Report) {
  const standard = schema["~standard"];
  return {
    "~standard": {
      ...standard,
      async validate(value: unknown) {
        const validated = await standard.validate(value);
        if (validated.issues) report("input_rejected");
        return validated;
      },
    },
  } as Pick<T, "~standard">;
}

async function result<T extends Record<string, unknown>>(
  operation: () => Promise<T>,
  requestId: string,
  report: Report,
) {
  try {
    const structuredContent = await operation();
    report("success");
    return {
      structuredContent,
      content: [{ type: "text" as const, text: JSON.stringify(structuredContent) }],
    };
  } catch (error) {
    report("tool_error");
    const code = error instanceof ApiError ? error.code : "INTERNAL_ERROR";
    return {
      isError: true,
      content: [{ type: "text" as const, text: `${code} (request ${requestId})` }],
    };
  }
}

export function probeServer(
  posts: PostsService,
  probe: Probe,
  write: boolean,
  requestId: string,
  signal: AbortSignal,
  report: Report,
) {
  const server = new McpServer(
    { name: "publishing-hub-probe", version: "0.1.0" },
    { logger: {}, maxToolInputElements: 32 },
  );
  server.registerTool(
    "list_posts",
    {
      ...publishedTools.list_posts,
      inputSchema: observeInput(publishedTools.list_posts.inputSchema, report),
    },
    (input) =>
      result(
        async () => publishedTools.list_posts.outputSchema.parse(await posts.listPublished(input)),
        requestId,
        report,
      ),
  );
  server.registerTool(
    "get_post",
    {
      ...publishedTools.get_post,
      inputSchema: observeInput(publishedTools.get_post.inputSchema, report),
    },
    ({ slug }) =>
      result(
        async () =>
          publishedTools.get_post.outputSchema.parse(await posts.getPublishedBySlug(slug)),
        requestId,
        report,
      ),
  );
  const mode = probe.mode;
  if (write && (mode === "manual" || mode === "scheduled")) {
    server.registerTool(
      "create_draft",
      {
        description: `Create only the fixed ${mode} test draft. Respect host approval. Never retry an uncertain write.`,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
        inputSchema: observeInput(
          safeMcpInput(z.strictObject({ fixture: z.literal(mode) })),
          report,
        ),
        outputSchema: z.strictObject({ slug: z.string(), status: z.literal("draft") }),
      },
      () =>
        result(
          async () => {
            signal.throwIfAborted();
            if (Date.now() >= probe.expires) throw new ApiError("FORBIDDEN");
            const draft = CreateDraftSchema.parse({
              slug: `pr19-${mode}-probe`,
              title: `Disposable ${mode} probe`,
              summary: "Synthetic MCP fixture.",
              body: "This fictional draft tests an isolated connection.",
            });
            await posts.createDraft(draft);
            return { slug: draft.slug, status: "draft" as const };
          },
          requestId,
          report,
        ),
    );
  }
  return server;
}
