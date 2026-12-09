import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { Controller, Get, Header, Param, Res } from "@nestjs/common";
import type { Response } from "express";
import { ApiError } from "../errors/api-error.ts";
import { createOpenApiDocument } from "./document.ts";

const require = createRequire(import.meta.url);
const assets = {
  "swagger-ui.css": "swagger-ui-dist/swagger-ui.css",
  "swagger-ui-bundle.js": "swagger-ui-dist/swagger-ui-bundle.js",
} as const;

@Controller()
export class DocsController {
  @Get("openapi.json")
  @Header("Cache-Control", "no-store")
  spec() {
    return createOpenApiDocument();
  }

  @Get("docs")
  @Header("Cache-Control", "no-store")
  @Header("Content-Type", "text/html; charset=utf-8")
  @Header(
    "Content-Security-Policy",
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  )
  docs() {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Publishing Hub API</title><link rel="stylesheet" href="/api/docs-assets/swagger-ui.css">
</head><body><div id="swagger-ui"></div><script src="/api/docs-assets/swagger-ui-bundle.js"></script>
<script src="/api/docs-assets/init.js"></script></body></html>`;
  }

  @Get("docs-assets/:asset")
  @Header("Cache-Control", "no-store")
  async asset(@Param("asset") asset: string, @Res() response: Response) {
    if (asset === "init.js") {
      response
        .type("application/javascript")
        .send(
          'SwaggerUIBundle({ url: "/api/openapi.json", dom_id: "#swagger-ui", validatorUrl: null, persistAuthorization: false, queryConfigEnabled: false });',
        );
      return;
    }
    if (asset !== "swagger-ui.css" && asset !== "swagger-ui-bundle.js") {
      throw new ApiError("NOT_FOUND");
    }
    const content = await readFile(require.resolve(assets[asset]));
    response.type(asset.endsWith(".css") ? "text/css" : "application/javascript").send(content);
  }
}
