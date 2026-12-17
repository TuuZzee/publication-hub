import type { ComponentProps } from "react";

export function AdminLink(props: ComponentProps<"a">) {
  // Document navigation gives protected pages a fresh session check and avoids the router cache.
  // oxlint-disable-next-line next/no-html-link-for-pages
  return <a data-admin-link="" {...props} />;
}
