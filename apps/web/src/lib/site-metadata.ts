import "server-only";
import type { Metadata } from "next";

export const siteName = "Publishing Hub";
export const siteDescription =
  "A Markdown publishing platform with a public reader, protected editor, and MCP-powered draft creation.";

export function publicOrigin() {
  const url = URL.parse(process.env.PUBLIC_BASE_URL ?? "http://127.0.0.1:3000");
  if (
    !url ||
    url.username ||
    url.password ||
    url.href !== url.origin + "/" ||
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
  ) {
    throw new Error("PUBLIC_BASE_URL must be an HTTPS origin or a local development origin.");
  }
  return url;
}

export function sharingMetadata(title: string, description: string, url: string): Metadata {
  const images = [{ url: "/opengraph-image", alt: siteName, width: 1200, height: 630 }];
  return {
    description,
    openGraph: {
      title,
      description,
      siteName,
      url,
      type: url === "/" ? "website" : "article",
      images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
