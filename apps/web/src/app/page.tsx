import type { Metadata } from "next";
import { ReaderLink } from "@/components/reader-link";
import { connection } from "next/server";
import {
  PostPagination,
  PublicationDate,
  ReaderFailure,
  ReaderNotice,
  ReaderNoticeBody,
  ReaderText,
} from "@/components/reader-ui";
import { lastPage, paginationHref, readPagination } from "@/lib/pagination";
import { readPublishedPosts } from "@/lib/public-api";

export const metadata: Metadata = { alternates: { canonical: "/" } };

type Query = Record<string, string | string[] | undefined>;

async function renderPostFeed(query: Query) {
  const parsed = readPagination(query);
  const result = parsed.success
    ? await readPublishedPosts(parsed.data)
    : { kind: "invalid-query" as const };
  if (result.kind === "invalid-query") {
    return (
      <ReaderNotice title="invalidTitle">
        <ReaderNoticeBody description="invalidBody" back="/" />
      </ReaderNotice>
    );
  }
  if (result.kind !== "ok") {
    return (
      <ReaderFailure
        code={result.kind === "unavailable" ? (result.code ?? "SERVICE_UNAVAILABLE") : undefined}
      />
    );
  }

  const {
    data,
    pagination: { page, limit, total },
  } = result.data;
  const pages = lastPage(total, limit);
  if (page > pages) {
    return (
      <ReaderNotice title="beyondTitle">
        <ReaderNoticeBody description="beyondBody" back={paginationHref(1, limit)} />
      </ReaderNotice>
    );
  }
  if (total === 0) {
    return (
      <ReaderNotice title="emptyTitle">
        <ReaderNoticeBody description="emptyBody" />
      </ReaderNotice>
    );
  }

  return (
    <>
      <ul className="divide-y divide-border border-y border-border">
        {data.map((post) => (
          <li key={post.id}>
            <article className="grid gap-2 py-6 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-7 sm:py-8">
              <p className="text-sm leading-7 tabular-nums text-muted-foreground">
                <PublicationDate value={post.publishedAt} />
              </p>
              <div>
                <h2 className="text-[1.45rem] leading-tight font-semibold tracking-tight sm:text-[1.7rem]">
                  <ReaderLink
                    href={`/posts/${post.slug}`}

                    className="decoration-primary decoration-2 underline-offset-5 hover:underline"
                  >
                    {post.title}
                  </ReaderLink>
                </h2>
                {post.summary && (
                  <p className="mt-2 max-w-[65ch] leading-relaxed text-muted-foreground">
                    {post.summary}
                  </p>
                )}
              </div>
            </article>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <PostPagination
          page={page}
          total={pages}
          previous={page > 1 ? paginationHref(page - 1, limit) : undefined}
          next={page < pages ? paginationHref(page + 1, limit) : undefined}
        />
      )}
    </>
  );
}

export default async function HomePage({ searchParams }: { searchParams: Promise<Query> }) {
  await connection();
  return (
    <div className="site-container py-12 sm:py-20">
      <h1 className="reader-heading mb-8 sm:mb-12">
        <ReaderText name="heading" />
      </h1>
      {await renderPostFeed(await searchParams)}
    </div>
  );
}
