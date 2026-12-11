"use client";

import type { ErrorInfo } from "next/error";
import { ReaderFailure } from "@/components/reader-ui";

export default function Error({ retry }: Pick<ErrorInfo, "retry">) {
  return (
    <div className="reading-width py-16">
      <ReaderFailure retry={retry} />
    </div>
  );
}
