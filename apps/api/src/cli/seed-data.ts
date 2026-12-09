import { ConfigurationError } from "../config.ts";
import { readDatabaseUrl } from "../database/config.ts";
import type { PostsService } from "../posts/posts.service.ts";

const samples = [
  {
    slug: "example-night-market-notes",
    title: "Notes from the fictional Lantern Market",
    summary: "A short dispatch from an imaginary neighborhood.",
    body: "# Night market notes\n\nPaper lanterns led the way to the book stall. The fictional market returns next Saturday.",
    publish: true,
  },
  {
    slug: "example-library-draft",
    title: "A library visit in progress",
    summary: "An unpublished outline for a fictional neighborhood library.",
    body: "# Library visit\n\nDraft outline for a story about the library's reading room.",
    publish: false,
  },
] as const;

export function readSeedDatabase(env = process.env) {
  const url = readDatabaseUrl(env);
  const { NODE_ENV, PUBLIC_BASE_URL, POSTGRES_PORT } = env;
  const publicOrigin = PUBLIC_BASE_URL && URL.parse(PUBLIC_BASE_URL);
  if (
    (NODE_ENV && NODE_ENV !== "development") ||
    (PUBLIC_BASE_URL &&
      (!publicOrigin ||
        publicOrigin.protocol !== "http:" ||
        !["127.0.0.1", "localhost", "[::1]"].includes(publicOrigin.hostname))) ||
    !url ||
    url.hostname !== "127.0.0.1" ||
    url.port !== (POSTGRES_PORT ?? "54329") ||
    url.pathname !== "/publication_hub" ||
    url.username !== "publication_hub" ||
    !url.password ||
    url.search
  ) {
    throw new ConfigurationError(
      "Seeding requires the local Compose development database and role on the configured loopback port.",
    );
  }
  return url;
}

export async function seedSamplePosts(service: PostsService) {
  for (const { publish, ...content } of samples) await service.seedSample(content, publish);
}
