import "reflect-metadata";
import { expect, it, vi } from "vitest";
import { seedSamplePosts } from "../src/cli/seed-data.ts";
import { DatabaseService } from "../src/database/database.module.ts";
import { applyMigrations } from "../src/database/migrations.ts";
import { PostsRepository } from "../src/posts/posts.repository.ts";
import { PostsService } from "../src/posts/posts.service.ts";
import { createIsolatedDatabase } from "./isolated-database.ts";

const publishedSlug = "example-night-market-notes";
const draftSlug = "example-library-draft";

async function withPosts(
  run: (service: PostsService, repository: PostsRepository) => Promise<void>,
) {
  const db = await createIsolatedDatabase();
  try {
    await applyMigrations(db);
    const repository = new PostsRepository(new DatabaseService(db));
    await run(new PostsService(repository), repository);
  } finally {
    await db.dispose();
  }
}

it("rolls back an interrupted publication, retries cleanly, and leaves repeated runs unchanged", async () => {
  await withPosts(async (service, repository) => {
    const failure = new Error("interrupted");
    vi.spyOn(repository, "publishDraft").mockRejectedValueOnce(failure);
    await expect(seedSamplePosts(service)).rejects.toBe(failure);
    const page = { page: 1, limit: 10 };
    expect((await service.listAll(page)).data).toEqual([]);

    await seedSamplePosts(service);
    const seeded = await service.listAll(page);
    expect(seeded.data).toHaveLength(2);
    expect(seeded.data).toContainEqual(
      expect.objectContaining({ slug: publishedSlug, status: "published" }),
    );
    expect(seeded.data).toContainEqual(
      expect.objectContaining({ slug: draftSlug, status: "draft" }),
    );
    await seedSamplePosts(service);
    expect(await service.listAll(page)).toEqual(seeded);
  });
});

it("preserves a legacy partial sample, an edited collision and an unrelated record", async () => {
  await withPosts(async (service) => {
    const existing = await Promise.all(
      [
        {
          title: "Notes from the fictional Lantern Market",
          slug: publishedSlug,
          summary: "A short dispatch from an imaginary neighborhood.",
          body: "# Night market notes\n\nPaper lanterns led the way to the book stall. The fictional market returns next Saturday.",
        },
        { title: "Edited library sample", slug: draftSlug, body: "Keep this edit" },
        { title: "Unrelated", slug: "unrelated", body: "Keep this record" },
      ].map((draft) => service.createDraft(draft)),
    );
    await seedSamplePosts(service);
    expect(await Promise.all(existing.map(({ id }) => service.getById(id)))).toEqual(existing);
    expect((await service.listAll({ page: 1, limit: 10 })).data).toHaveLength(3);
  });
});
