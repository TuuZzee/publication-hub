"use client";

import { ReaderFailure } from "@/components/reader-ui";

export default function Error({ retry }: { retry: () => void }) {
  return (
    <div className="reading-width py-16">
      <ReaderFailure retry={retry} />
    </div>
  );
}
