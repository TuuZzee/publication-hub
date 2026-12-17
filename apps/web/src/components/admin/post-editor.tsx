"use client";

import { Spinner } from "@/components/ui/spinner";
import { AdminLink } from "@/components/admin/admin-link";
import type { Post } from "@publication-hub/contracts";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import { MarkdownContent } from "@/components/markdown-content";
import { PublicationDate } from "@/components/reader-ui";
import { Button } from "@/components/ui/button";
import { createAdminDraft, mutateAdminPost, type PostAction } from "@/lib/admin-client";
import {
  draftChanges,
  draftFields,
  parseDraftChanges,
  parseNewDraft,
  postActions,
  validationFailure,
} from "@/lib/admin-form";
import type { AdminFailure } from "@/lib/admin-response";
import { adminLink, AdminError, AdminField, fieldControl, StatusBadge } from "./admin-ui";
import { ConfirmDialog, type Confirmation } from "./confirm-dialog";

import { allowDraftNavigation, guardUnsavedDraft } from "./draft-navigation";
import { useFormReady } from "./use-form-ready";

const fieldNames = ["title", "slug", "summary", "body"] as const;

export function PostEditor({
  initialPost,
  created = false,
}: {
  initialPost?: Post;
  created?: boolean;
}) {
  const t = useTranslations("admin");
  const ready = useFormReady();
  const busy = useRef(false);
  const [post, setPost] = useState(initialPost);
  const [fields, setFields] = useState(() => draftFields(initialPost));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<AdminFailure>();
  const [feedback, setFeedback] = useState<
    "created" | "saved" | "published" | "unpublished" | undefined
  >(created ? "created" : undefined);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const changes = post ? draftChanges(fields, post) : {};
  const dirty = post ? Object.keys(changes).length > 0 : Object.values(fields).some(Boolean);
  const actions = postActions(post?.status ?? "draft", dirty);
  const previewId = useId();
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    if (!created) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("created");
    window.history.replaceState(null, "", url);
  }, [created]);

  useEffect(() => {
    if (dirty) return guardUnsavedDraft();
  }, [dirty]);

  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (error && !pending)
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [error, pending]);

  async function run(action: PostAction) {
    if (!ready || busy.current) return;
    setError(undefined);
    setFeedback(undefined);

    const creation = post ? undefined : parseNewDraft(fields);
    const update = post && action === "save" ? parseDraftChanges(changes) : undefined;
    const validation = creation ?? update;
    if (validation && !validation.success) {
      setError(validationFailure(validation.error));
      return;
    }

    busy.current = true;
    setPending(true);
    try {
      if (creation?.success) {
        const result = await createAdminDraft(creation.data);
        if (result.ok) {
          allowDraftNavigation();
          window.location.replace(`/admin/posts/${result.data.id}?created=1`);
        } else {
          setError(result);
        }
        return;
      }
      if (!post) return;
      const result =
        action === "save"
          ? update?.success && (await mutateAdminPost(post, { kind: action, changes: update.data }))
          : await mutateAdminPost(post, { kind: action });
      if (!result) return;
      if (!result.ok) {
        setError(result);
        return;
      }
      if (!result.data) {
        allowDraftNavigation();
        window.location.replace("/admin/posts");
        return;
      }
      if (action === "publish") setPreviewOpen(false);
      setPost(result.data);
      setFields(draftFields(result.data));
      setFeedback(action === "save" ? "saved" : action === "publish" ? "published" : "unpublished");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (actions.editable && (!post || dirty)) void run("save");
  }

  function reload() {
    if (dirty) setConfirmation("reload");
    else window.location.reload();
  }

  function cancel() {
    if (!post) {
      window.location.assign("/admin/posts");
      return;
    }
    setFields(draftFields(post));
    setError(undefined);
    setFeedback(undefined);
  }

  function confirm(action: Confirmation) {
    if (action === "reload") {
      allowDraftNavigation();
      window.location.reload();
    } else void run(action);
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {t(!post ? "newPost" : actions.editable ? "edit" : "view")}
        </h1>
        {post && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
            <StatusBadge status={post.status} />
            <span>
              {t("updated")} <PublicationDate value={post.updatedAt} />
            </span>
            {post.publishedAt && (
              <span>
                {t("publishedAt")} <PublicationDate value={post.publishedAt} />
              </span>
            )}
            {!actions.editable && (
              <AdminLink href={`/posts/${post.slug}`} className={adminLink}>
                {t("publicLink")}
              </AdminLink>
            )}
          </div>
        )}
      </div>
      {error && <AdminError error={error} reload={reload} />}
      {feedback && (
        <p role="status" className="rounded-md border border-border bg-card p-3 font-medium">
          {t(`feedback.${feedback}`)}
        </p>
      )}
      {!actions.editable && <p className="text-sm text-muted-foreground">{t("readOnly")}</p>}
      <form ref={form} method="post" onSubmit={submit} className="grid gap-5" aria-busy={pending}>
        {fieldNames.map((name) => {
          const required = name !== "summary";
          const readOnly = !ready || pending || !actions.editable || (name === "slug" && !!post);
          const updateField = (value: string) => {
            setFields((current) => ({ ...current, [name]: value }));
            setFeedback(undefined);
          };
          return (
            <AdminField
              key={name}
              name={name}
              error={error}
              hint={name === "slug" && !post ? t("slugHint") : undefined}
            >
              {(attributes) =>
                name === "body" || name === "summary" ? (
                  <textarea
                    {...attributes}
                    required={required}
                    readOnly={readOnly}
                    className={`${fieldControl} resize-y ${name === "body" ? "min-h-70 font-mono" : ""}`}
                    rows={name === "body" ? 14 : 3}
                    value={fields[name]}
                    onChange={(event) => updateField(event.target.value)}
                  />
                ) : (
                  <input
                    {...attributes}
                    required={required}
                    readOnly={readOnly}
                    className={fieldControl}
                    value={fields[name]}
                    onChange={(event) => updateField(event.target.value)}
                  />
                )
              }
            </AdminField>
          );
        })}
        {dirty && (
          <p className="text-sm text-muted-foreground" role="status">
            {t("unsaved")}
          </p>
        )}
        {actions.editable && (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={!ready || pending || (!!post && !dirty)}>
              {pending && !post && <Spinner className="me-2" />}
              {t(pending ? "pending" : post ? "save" : "create")}
            </Button>
            <Button disabled={!ready || pending || (!!post && !dirty)} onClick={cancel}>
              {t("cancel")}
            </Button>
            <Button
              disabled={!ready || pending}
              aria-expanded={previewOpen}
              aria-controls={previewId}
              onClick={() => setPreviewOpen((open) => !open)}
            >
              {t(previewOpen ? "hidePreview" : "preview")}
            </Button>
          </div>
        )}
      </form>
      {actions.editable && (
        <section
          id={previewId}
          aria-label={t("preview")}
          hidden={!previewOpen}
          className="rounded-md border border-border bg-background px-5 py-7 sm:px-8"
        >
          {previewOpen && (
            <article className="mx-auto max-w-[65ch]">
              <header className="border-b border-border pb-5">
                <h2 className="text-3xl font-semibold tracking-tight">
                  {fields.title.trim() ? fields.title : t("untitledPreview")}
                </h2>
                {fields.summary.trim() && (
                  <p className="mt-3 text-lg text-muted-foreground">{fields.summary}</p>
                )}
              </header>
              <div className="pt-5">
                <MarkdownContent body={fields.body} />
              </div>
            </article>
          )}
        </section>
      )}
      {post && (
        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center gap-3">
            {actions.editable && (
              <Button
                disabled={!ready || pending || !actions.publish}
                onClick={() => void run("publish")}
              >
                {t("publish")}
              </Button>
            )}
            {actions.unpublish && (
              <Button disabled={!ready || pending} onClick={() => setConfirmation("unpublish")}>
                {t("unpublish")}
              </Button>
            )}
            {actions.delete && (
              <Button
                className="border-primary text-primary"
                disabled={!ready || pending}
                onClick={() => setConfirmation("delete")}
              >
                {t("delete")}
              </Button>
            )}
          </div>
          {actions.editable && dirty && (
            <p className="text-sm text-muted-foreground">{t("saveFirst")}</p>
          )}
          {pending && (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner />
              {t("pending")}
            </p>
          )}
        </div>
      )}
      <ConfirmDialog
        action={confirmation}
        onClose={() => setConfirmation(null)}
        onConfirm={confirm}
      />
    </div>
  );
}
