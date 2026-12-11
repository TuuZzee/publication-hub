import {
  ApiValidationIssueSchema,
  CreateDraftSchema,
  UpdateDraftSchema,
  type ApiValidationIssue,
  type Post,
  type PostStatus,
  type UpdateDraft,
} from "@publication-hub/contracts";
import { adminFailure } from "./admin-response";

export type DraftFields = { title: string; slug: string; summary: string; body: string };

export function draftFields(post?: Post): DraftFields {
  return {
    title: post?.title ?? "",
    slug: post?.slug ?? "",
    summary: post?.summary ?? "",
    body: post?.body ?? "",
  };
}

export function parseNewDraft(fields: DraftFields) {
  return CreateDraftSchema.safeParse({
    ...fields,
    summary: fields.summary === "" ? null : fields.summary,
  });
}

export function draftChanges(fields: DraftFields, post: Post) {
  const changes: UpdateDraft = {};
  if (fields.title !== post.title) changes.title = fields.title;
  const summary = fields.summary === "" ? null : fields.summary;
  if (fields.summary !== (post.summary ?? "")) changes.summary = summary;
  if (fields.body !== post.body) changes.body = fields.body;
  return changes;
}

export function parseDraftChanges(changes: UpdateDraft) {
  return UpdateDraftSchema.safeParse(changes);
}

export function postActions(status: PostStatus, dirty: boolean) {
  return {
    editable: status === "draft",
    publish: status === "draft" && !dirty,
    unpublish: status === "published",
    delete: status === "draft",
  };
}

export function validationFailure(error: {
  issues: readonly { path: readonly PropertyKey[]; code: string }[];
}) {
  const fields = new Map<ApiValidationIssue["field"], ApiValidationIssue>();
  for (const issue of error.issues) {
    if (issue.path.length !== 1) continue;
    const code =
      issue.code === "too_small"
        ? "TOO_SHORT"
        : issue.code === "too_big"
          ? "TOO_LONG"
          : "INVALID_FORMAT";
    const parsed = ApiValidationIssueSchema.safeParse({ field: issue.path[0], code });
    if (parsed.success && !fields.has(parsed.data.field))
      fields.set(parsed.data.field, parsed.data);
  }
  return adminFailure("VALIDATION_FAILED", [...fields.values()]);
}
