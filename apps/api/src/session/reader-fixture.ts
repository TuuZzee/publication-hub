import type { DatabaseService } from "../database/database.module.ts";
import { posts } from "../database/schema.ts";

export async function prepareReaderFixture(db: DatabaseService["db"]) {
  const earlierDate = new Date("2026-11-18T08:00:00.000Z");
  const featureDate = new Date("2026-11-25T08:00:00.000Z");
  await db.insert(posts).values([
    {
      title: "A short walk before sunrise",
      slug: "a-short-walk",
      body: "Footsteps echoed along the empty street.",
      status: "published",
      createdAt: earlierDate,
      updatedAt: earlierDate,
      publishedAt: earlierDate,
    },
    {
      status: "published",
      createdAt: featureDate,
      updatedAt: featureDate,
      publishedAt: featureDate,
      title: "Notes from the riverside",
      slug: "notes-from-the-riverside",
      summary: "A short field note on the small changes you only notice on foot.",
      body: [
        "## A quieter route",
        "",
        "The river path was **quiet** just after sunrise.",
        "",
        "- Follow the embankment.",
        "- Cross the footbridge.",
        "",
        "> The water was still.",
        "",
        "Read [the earlier walk](/posts/a-short-walk) or [an external reference](https://example.test/reading).",
        "",
        "<script>window.readerScript = true</script>",
        "",
        '<img src="/missing-raw.png" onerror="window.readerHandler = true">',
        "",
        "[unsafe link](javascript:globalThis.readerLink=true)",
        "[encoded link](&#106;avascript:alert%281%29)",
        "[percent-encoded link](%6Aavascript%3Aalert%281%29)",
        "[data link](data:text/html,unsafe)",
        "![unsafe image](data:image/svg+xml,unsafe)",
        "",
        "`<em>code sample</em>`",
        "",
        "```html",
        "<script>code example</script>",
        "```",
      ].join("\n"),
    },
    {
      title: "Private draft fixture",
      slug: "private-reader-draft",
      body: "Private.",
    },
  ]);
}
