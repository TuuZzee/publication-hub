import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { MarkdownContent } from "@/components/markdown-content";
import { AllPostsLink, PublicationDate, ReaderFailure } from "@/components/reader-ui";
import { sharingMetadata, siteDescription } from "@/lib/site-metadata";
import { readPublishedPost } from "@/lib/public-api";

type Route = { params: Promise<{ slug: string }> };

// Share the same validated response with metadata during this request only.
const loadPost = cache(readPublishedPost);

export async function generateMetadata({ params }: Route): Promise<Metadata> {
  const result = await loadPost((await params).slug);
  if (result.kind !== "ok") return {};
  const { title, summary, slug } = result.data;
  const canonical = `/posts/${slug}`;
  return {
    title,
    alternates: { canonical },
    ...sharingMetadata(title, summary?.trim() || siteDescription, canonical),
  };
}

export default async function PostPage({ params }: Route) {
  const result = await loadPost((await params).slug);
  if (result.kind === "missing") notFound();

  return (
    <div className="reading-width py-10 sm:py-16">
      <AllPostsLink />
      {result.kind === "ok" ? (
        <article className="mt-8 sm:mt-12">
          <header className="border-b border-border pb-7 sm:pb-9">
            <p className="mb-3 text-sm tabular-nums text-muted-foreground">
              <PublicationDate value={result.data.publishedAt} label />
            </p>
            <h1 className="reader-heading">{result.data.title}</h1>
            {result.data.summary && (
              <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
                {result.data.summary}
              </p>
            )}
          </header>
          <div className="pt-7 sm:pt-9">
            <MarkdownContent body={result.data.body} />
          </div>
        </article>
      ) : (
        <div className="mt-8">
          <ReaderFailure
            code={
              result.kind === "unavailable" ? (result.code ?? "SERVICE_UNAVAILABLE") : undefined
            }
          />
        </div>
      )}
    </div>
  );
}
