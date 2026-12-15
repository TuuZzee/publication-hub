import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { McpConfigurationError, readMcpConfig } from "./config.js";
import { createMcpServer } from "./server.js";

try {
  const config = readMcpConfig();
  const handle = serveStdio(() => createMcpServer(config), {
    onerror: () => console.error("Publishing Hub MCP encountered a stdio protocol error."),
  });
  const close = () => {
    void handle.close().catch(() => {
      console.error("Publishing Hub MCP could not close its stdio transport.");
      process.exitCode = 1;
    });
  };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
} catch (error) {
  console.error(
    error instanceof McpConfigurationError ? error.message : "Publishing Hub MCP could not start.",
  );
  process.exitCode = 1;
}
