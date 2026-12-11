import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { apiInternalOrigin } from "../../lib/api-origin";
import { readApiWithSession } from "../../lib/server-api";

export const dynamic = "force-dynamic";

export default async function SessionFixturePage() {
  if (
    process.env.ENABLE_SESSION_FIXTURE !== "1" ||
    apiInternalOrigin() !== "http://127.0.0.1:4100" ||
    process.env.PUBLIC_BASE_URL !== "http://127.0.0.1:3100"
  ) {
    notFound();
  }
  if ((await headers()).get("x-reader-fixture-error") === "1") {
    throw new Error("Unexpected reader fixture rendering error");
  }
  const result = await readApiWithSession("/api/session-fixture");
  return (
    <>
      <p>{result.ok ? "Session recognized" : "Session unavailable"}</p>
      <Link href="/">Home</Link>
    </>
  );
}
