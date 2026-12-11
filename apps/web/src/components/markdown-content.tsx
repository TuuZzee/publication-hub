import Markdown from "react-markdown";
import { markdownUrl } from "@/lib/markdown-url";

export function MarkdownContent({ body }: { body: string }) {
  return (
    <div className="article-body">
      <Markdown
        skipHtml
        urlTransform={(url, key) =>
          key === "href" || key === "src" ? markdownUrl(url, key) : undefined
        }
        components={{
          a({ href, children }) {
            if (!href) return children;
            return (
              <a href={href} rel={/^https?:\/\//i.test(href) ? "noopener noreferrer" : undefined}>
                {children}
              </a>
            );
          },
          img({ src, alt }) {
            if (!src) return alt;
            // oxlint-disable-next-line next/no-img-element -- Authored images have no known dimensions and load directly in the browser.
            return <img src={src} alt={alt ?? ""} loading="lazy" referrerPolicy="no-referrer" />;
          },
          h1({ children }) {
            return <h2>{children}</h2>;
          },
        }}
      >
        {body}
      </Markdown>
    </div>
  );
}
