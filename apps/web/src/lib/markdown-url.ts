export function markdownUrl(value: string, key: "href" | "src"): string | undefined {
  if (!value || value.startsWith("//") || /[\s\\]/.test(value)) return;
  if (
    [...value].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
  )
    return;

  if (/^https?:\/\//i.test(value)) {
    const url = URL.parse(value);
    if (!url || url.username || url.password || (key === "src" && url.protocol !== "https:"))
      return;
    return value;
  }

  // Check the first path component for encoded schemes and leading path separators.
  const prefix = value.split(/[/?#]/, 1)[0];
  try {
    if (/[\s:%/\\]/.test(decodeURIComponent(prefix))) return;
  } catch {
    return;
  }

  if (key === "src" && /^[?#]/.test(value)) return;
  return value;
}
