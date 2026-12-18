"use client";

import { Spinner } from "@/components/ui/spinner";
import type { ApiErrorCode } from "@publication-hub/contracts";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useTransition, type ReactNode } from "react";
import { ReaderLink } from "@/components/reader-link";
import { Button, buttonStyles } from "@/components/ui/button";
import { localizedApiError } from "@/i18n/errors";
import { isLocale, type messages } from "@/i18n/messages";
import { formatPublicationDate } from "@/lib/publication-date";

type ReaderKey = keyof typeof messages.en.reader;

export function ReaderText({ name }: { name: ReaderKey }) {
  return useTranslations("reader")(name);
}

export function PublicationDate({ value, label = false }: { value: string; label?: boolean }) {
  const locale = useLocale();
  const t = useTranslations("reader");
  const date = formatPublicationDate(isLocale(locale) ? locale : "en", value);
  return <time dateTime={value}>{label ? t("published", { date }) : date}</time>;
}

export function PostPagination({
  page,
  total,
  previous,
  next,
}: {
  page: number;
  total: number;
  previous?: string;
  next?: string;
}) {
  const t = useTranslations("reader");
  return (
    <nav aria-label={t("pagination")} className="flex flex-wrap items-center gap-3 pt-6">
      {previous && (
        <ReaderLink className={buttonStyles} href={previous}>
          {t("previous")}
        </ReaderLink>
      )}
      <p className="text-sm tabular-nums text-muted-foreground">{t("position", { page, total })}</p>
      {next && (
        <ReaderLink className={buttonStyles} href={next}>
          {t("next")}
        </ReaderLink>
      )}
    </nav>
  );
}

export function ReaderNotice({ title, children }: { title: ReaderKey; children: ReactNode }) {
  const t = useTranslations("reader");
  return (
    <section className="rounded-md border border-border bg-card p-5 sm:p-7">
      <h2 className="text-xl font-semibold tracking-tight">{t(title)}</h2>
      {children}
    </section>
  );
}

export function ReaderNoticeBody({ description, back }: { description: ReaderKey; back?: string }) {
  const t = useTranslations("reader");
  return (
    <>
      <p className="mt-2 text-muted-foreground">{t(description)}</p>
      {back && (
        <ReaderLink className={`${buttonStyles} mt-5`} href={back}>
          {t("back")}
        </ReaderLink>
      )}
    </>
  );
}

export function ReaderFailure({
  code = "INTERNAL_ERROR",
  retry,
}: {
  code?: ApiErrorCode;
  retry?: () => void;
}) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("reader");
  const [pending, startTransition] = useTransition();
  return (
    <ReaderNotice title="errorTitle">
      <p className="mt-2 text-muted-foreground" role="alert">
        {localizedApiError(isLocale(locale) ? locale : "en", code)}
      </p>
      <Button
        className="mt-5"
        disabled={pending}
        onClick={() => startTransition(retry ?? router.refresh)}
      >
        {pending && <Spinner className="me-2" />}
        {t(pending ? "loading" : "retry")}
      </Button>
    </ReaderNotice>
  );
}

export function AllPostsLink() {
  const t = useTranslations("reader");
  return (
    <ReaderLink
      className="inline-flex items-center gap-2 text-sm font-semibold text-primary"
      href="/"
    >
      <span aria-hidden="true">←</span> {t("back")}
    </ReaderLink>
  );
}
