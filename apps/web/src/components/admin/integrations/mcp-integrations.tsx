"use client";

import { Spinner } from "@/components/ui/spinner";
import {
  draftCreationScope,
  maximumCredentialDays,
  type ApiCredentialList,
  type ApiCredentialMetadata,
  type Pagination,
} from "@publication-hub/contracts";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { PublicationDate } from "@/components/reader-ui";
import { Button, buttonStyles } from "@/components/ui/button";
import { issueCredential, readBrowserCredentials, revokeCredential } from "@/lib/admin-client";
import type { AdminFailure, AdminResult } from "@/lib/admin-response";
import { lastPage, paginationHref } from "@/lib/pagination";
import { AdminLink } from "../admin-link";
import { AdminError, AdminReadError, fieldControl } from "../admin-ui";
import { useFormReady } from "../use-form-ready";
import { CredentialDialog } from "./credential-dialog";
import { SetupGuide } from "./setup-guide";

type Dialog =
  | { kind: "create" }
  | { kind: "revoke"; row: ApiCredentialMetadata }
  | { kind: "reveal"; token: string };

export function McpIntegrations({
  initial,
  pagination,
}: {
  initial: AdminResult<ApiCredentialList>;
  pagination: Pagination;
}) {
  const t = useTranslations("integrations");
  const reader = useTranslations("reader");
  const ready = useFormReady();
  const [list, setList] = useState(initial);
  const [dialog, setDialog] = useState<Dialog>();
  const [pending, setPending] = useState(false);
  const [issueFailure, setIssueFailure] = useState<AdminFailure>();
  const [feedback, setFeedback] = useState<"issued" | "revokeDone">();
  const [clipboard, setClipboard] = useState<"copied" | "copyFailed">();
  const trigger = useRef<HTMLButtonElement>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const operation = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    function invalidateOperation() {
      operation.current++;
      busy.current = false;
    }
    function clearOnLeave() {
      invalidateOperation();
      flushSync(() => {
        setDialog(undefined);
        setPending(false);
      });
    }
    window.addEventListener("pagehide", clearOnLeave);
    return () => {
      invalidateOperation();
      window.removeEventListener("pagehide", clearOnLeave);
    };
  }, []);

  function openDialog(button: HTMLButtonElement, next: Dialog) {
    trigger.current = button;
    setIssueFailure(undefined);
    setFeedback(undefined);
    setClipboard(undefined);
    setDialog(next);
  }

  function dismiss() {
    setDialog(undefined);
    setClipboard(undefined);
    const previous = trigger.current;
    requestAnimationFrame(() => {
      (previous?.isConnected && !previous.disabled ? previous : createButton.current)?.focus();
    });
  }

  async function submit(
    input: { action: "issue"; fields: FormData } | { action: "revoke"; id: string },
  ) {
    if (busy.current) return;
    busy.current = true;
    const current = ++operation.current;
    setPending(true);
    setIssueFailure(undefined);
    try {
      if (input.action === "issue") {
        const result = await issueCredential({
          name: input.fields.get("name"),
          expiresInDays: Number(input.fields.get("expiresInDays")),
        });
        if (current !== operation.current) return;
        if (!result.ok) {
          if (result.code === "AUTH_REQUIRED") dismiss();
          setIssueFailure(result);
          return;
        }
        setDialog({ kind: "reveal", token: result.data.token });
        setFeedback("issued");
      } else {
        const result = await revokeCredential(input.id);
        if (current !== operation.current) return;
        if (!result.ok) {
          if (result.code === "AUTH_REQUIRED") dismiss();
          setIssueFailure(result);
          return;
        }
        setFeedback("revokeDone");
      }

      const updated = await readBrowserCredentials(pagination);
      if (current === operation.current) {
        if (input.action === "revoke" || (!updated.ok && updated.code === "AUTH_REQUIRED"))
          dismiss();
        setList(updated);
      }
    } finally {
      if (current === operation.current) {
        busy.current = false;
        setPending(false);
      }
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit({ action: "issue", fields: new FormData(event.currentTarget) });
  }

  async function copyCredential() {
    if (dialog?.kind !== "reveal") return;
    const current = operation.current;
    try {
      await navigator.clipboard.writeText(dialog.token);
      if (current === operation.current) setClipboard("copied");
    } catch {
      if (current === operation.current) setClipboard("copyFailed");
    }
  }

  const sessionError =
    issueFailure?.code === "AUTH_REQUIRED"
      ? issueFailure
      : !list.ok && list.code === "AUTH_REQUIRED"
        ? list
        : undefined;
  if (sessionError) return <AdminReadError error={sessionError} />;

  const pages = list.ok ? lastPage(list.data.pagination.total, pagination.limit) : 1;
  const pageHref = (page: number) =>
    paginationHref(page, pagination.limit, "/admin/integrations/mcp");
  const invalidName = issueFailure?.issues?.some(({ field }) => field === "name");
  const invalidDays = issueFailure?.issues?.some(({ field }) => field === "expiresInDays");

  function name(row: ApiCredentialMetadata) {
    return row.name ?? t("unnamed");
  }

  return (
    <>
      <section className="grid gap-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t("title")}</h1>
        <p>{t("overview")}</p>
        <p>{t("boundary")}</p>
      </section>
      <section aria-labelledby="mcp-credentials" aria-busy={pending} className="grid min-w-0 gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="mcp-credentials" className="text-xl font-semibold">
            {t("credentials")}
          </h2>
          <Button
            ref={createButton}
            disabled={!ready || pending}
            onClick={(event) => openDialog(event.currentTarget, { kind: "create" })}
          >
            {t("create")}
          </Button>
        </div>
        <p role="status">{feedback && t(feedback)}</p>
        {!dialog && issueFailure && <AdminError error={issueFailure} />}
        {!list.ok ? (
          <AdminReadError error={list} />
        ) : list.data.data.length === 0 ? (
          <p>{t("empty")}</p>
        ) : (
          <div
            role="region"
            aria-labelledby="mcp-credentials"
            tabIndex={0}
            className="max-w-full overflow-x-auto rounded-md border border-border"
          >
            <table className="w-full text-sm">
              <thead className="border-b border-border text-start">
                <tr>
                  {(["name", "scope", "status", "created", "expires", "actions"] as const).map(
                    (key) => (
                      <th key={key} scope="col" className="p-3 text-start">
                        {t(key)}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {list.data.data.map((row) => (
                  <tr key={row.id}>
                    <th scope="row" className="min-w-28 break-words p-3 text-start">
                      {name(row)}
                    </th>
                    <td className="p-3">
                      <code>{row.scope}</code>
                    </td>
                    <td className="p-3">
                      <span
                        className={
                          row.status === "active"
                            ? "font-semibold text-published"
                            : "text-muted-foreground"
                        }
                      >
                        {t(row.status)}
                      </span>
                    </td>
                    <td className="p-3">
                      <PublicationDate value={row.createdAt} />
                    </td>
                    <td className="p-3">
                      <PublicationDate value={row.expiresAt} />
                    </td>
                    <td className="p-3">
                      {row.status !== "revoked" && (
                        <Button
                          disabled={!ready || pending}
                          aria-label={t("revokeNamed", { name: name(row) })}
                          onClick={(event) =>
                            openDialog(event.currentTarget, { kind: "revoke", row })
                          }
                        >
                          {t("revoke")}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(pages > 1 || pagination.page > 1) && (
          <nav aria-label={reader("pagination")} className="flex flex-wrap items-center gap-3">
            {pagination.page > 1 && (
              <AdminLink
                className={buttonStyles}
                href={pageHref(Math.min(pagination.page - 1, pages))}
              >
                {reader("previous")}
              </AdminLink>
            )}
            <span>{reader("position", { page: pagination.page, total: pages })}</span>
            {pagination.page < pages && (
              <AdminLink className={buttonStyles} href={pageHref(pagination.page + 1)}>
                {reader("next")}
              </AdminLink>
            )}
          </nav>
        )}
        <p>{t("rotation")}</p>
      </section>
      <SetupGuide />
      {dialog?.kind === "create" && (
        <CredentialDialog
          title={t("create")}
          description={t("boundary")}
          onDismiss={dismiss}
          preventCancel={pending}
        >
          <form className="grid gap-3" onSubmit={create}>
            <p>
              <code>{draftCreationScope}</code>
            </p>
            <label className="grid gap-2">
              {t("name")}
              <input
                data-dialog-focus
                className={fieldControl}
                name="name"
                required
                maxLength={80}
                aria-invalid={invalidName || undefined}
                aria-describedby={invalidName ? "mcp-name-error" : undefined}
              />
            </label>
            {invalidName && (
              <p id="mcp-name-error" role="alert">
                {t("invalidName")}
              </p>
            )}
            <label className="grid gap-2">
              {t("days")}
              <input
                className={fieldControl}
                name="expiresInDays"
                required
                type="number"
                min={1}
                max={maximumCredentialDays}
                defaultValue={30}
                aria-invalid={invalidDays || undefined}
                aria-describedby={invalidDays ? "mcp-days-error" : "mcp-days-hint"}
              />
            </label>
            <p id="mcp-days-hint">{t("daysHint")}</p>
            {invalidDays && (
              <p id="mcp-days-error" role="alert">
                {t("invalidDays")}
              </p>
            )}
            {issueFailure && !invalidName && !invalidDays && <AdminError error={issueFailure} />}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" disabled={pending} onClick={dismiss}>
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Spinner className="me-2" />}
                {t(pending ? "pending" : "create")}
              </Button>
            </div>
          </form>
        </CredentialDialog>
      )}
      {dialog?.kind === "reveal" && (
        <CredentialDialog
          title={t("secretTitle")}
          description={t("secretBody")}
          onDismiss={dismiss}
          preventCancel
        >
          <p className="text-sm">{t("secretLabel")}</p>
          <code className="my-3 block break-all rounded border border-border bg-card p-3">
            {dialog.token}
          </code>
          <p className="text-sm text-muted-foreground">{t("clipboard")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button data-dialog-focus onClick={() => void copyCredential()}>
              {t("copyKey")}
            </Button>
            <Button onClick={dismiss}>{t("dismiss")}</Button>
          </div>
          <p role="status">{clipboard && t(clipboard)}</p>
        </CredentialDialog>
      )}
      {dialog?.kind === "revoke" && (
        <CredentialDialog
          title={t("revokeTitle")}
          description={t("revokeBody", { name: name(dialog.row) })}
          onDismiss={dismiss}
          preventCancel={pending}
        >
          {issueFailure && <AdminError error={issueFailure} />}
          <div className="flex flex-wrap justify-end gap-2">
            <Button data-dialog-focus disabled={pending} onClick={dismiss}>
              {t("cancel")}
            </Button>
            <Button
              disabled={pending}
              onClick={() => void submit({ action: "revoke", id: dialog.row.id })}
            >
              {pending && <Spinner className="me-2" />}
              {t(pending ? "pending" : "revoke")}
            </Button>
          </div>
        </CredentialDialog>
      )}
    </>
  );
}
