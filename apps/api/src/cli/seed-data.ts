import { readLocalDevelopmentDatabase } from "../database/local-development.ts";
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
  return readLocalDevelopmentDatabase("Seeding", env);
}

export async function seedSamplePosts(service: PostsService) {
  for (const { publish, ...content } of samples) await service.seedSample(content, publish);
}
