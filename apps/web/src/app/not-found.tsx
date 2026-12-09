import { ReaderNoticeBody, ReaderText } from "@/components/reader-ui";

export default function NotFound() {
  return (
    <div className="reading-width py-16">
      <h1 className="reader-heading">
        <ReaderText name="missingTitle" />
      </h1>
      <div className="mt-5">
        <ReaderNoticeBody description="missingBody" back="/" />
      </div>
    </div>
  );
}
