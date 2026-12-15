import type { Post } from "@publication-hub/contracts";

const timestamp = "2026-11-25T08:00:00.000Z";

export const draftInput = {
  title: "Release notes",
  slug: "release-notes",
  body: "# Release notes",
};

export const article = {
  id: "488a1389-d4dc-4ec8-a842-4d938d004172",
  title: "Public article",
  slug: "public-article",
  summary: null,
  body: "# Public Markdown",
  status: "published",
  createdAt: timestamp,
  updatedAt: timestamp,
  publishedAt: timestamp,
} satisfies Post;

export const draft = {
  ...article,
  ...draftInput,
  id: "a6e23488-23ea-4f45-9a42-f51ea62432be",
  status: "draft",
  publishedAt: null,
} satisfies Post;

const { body: _body, ...summary } = article;
export const list = { data: [summary], pagination: { page: 1, limit: 10, total: 1 } };
