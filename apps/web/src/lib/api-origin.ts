export function apiInternalOrigin() {
  const configured = process.env.API_INTERNAL_ORIGIN ?? "http://127.0.0.1:4000";
  const url = URL.parse(configured);
  if (
    !url ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("API_INTERNAL_ORIGIN must be an HTTP or HTTPS origin.");
  }
  return url.origin;
}
