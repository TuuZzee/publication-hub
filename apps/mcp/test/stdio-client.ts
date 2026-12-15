import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

export async function connectMcp(
  entrypoint: string,
  origin: string,
  apiKey?: string,
  mode: "legacy" | "auto" = "legacy",
) {
  const client = new Client(
    { name: "publishing-hub-test", version: "1.0.0" },
    { versionNegotiation: { mode } },
  );
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entrypoint],
    cwd: tmpdir(),
    stderr: "pipe",
    env: { PH_MCP_API_BASE_URL: origin, ...(apiKey ? { PH_MCP_API_KEY: apiKey } : {}) },
  });
  let diagnostics = "";
  const errors: Error[] = [];
  transport.stderr?.on("data", (data: Buffer) => {
    diagnostics += data.toString();
  });
  client.onerror = (error) => errors.push(error);
  try {
    await client.connect(transport);
  } catch (error) {
    await transport.close();
    throw error;
  }
  return { client, transport, errors, diagnostics: () => diagnostics };
}
