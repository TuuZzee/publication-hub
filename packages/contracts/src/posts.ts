import { z } from "zod";

export const PostStatusSchema = z.enum(["draft", "published"]);
export type PostStatus = z.infer<typeof PostStatusSchema>;

function boundedText(minimum: number, maximum: number) {
  // PostgreSQL and JSON Schema count characters, including astral code points, once.
  return z
    .string()
    .superRefine((value, context) => {
      const length = Array.from(value).length;
      if (length < minimum)
        context.addIssue({ code: "too_small", origin: "string", minimum, inclusive: true });
      if (length > maximum)
        context.addIssue({ code: "too_big", origin: "string", maximum, inclusive: true });
    })
    .meta({ minLength: minimum, maxLength: maximum });
}

export const PostSlugSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const draftContent = {
  title: boundedText(1, 160).regex(/\S/),
  summary: boundedText(0, 300).nullable(),
  body: boundedText(1, 50_000).regex(/\S/),
};

export const CreateDraftSchema = z.strictObject({
  ...draftContent,
  summary: draftContent.summary.optional(),
  slug: PostSlugSchema,
});
export type CreateDraft = z.infer<typeof CreateDraftSchema>;

export const UpdateDraftSchema = z
  .strictObject(draftContent)
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined))
  .meta({ minProperties: 1 });
export type UpdateDraft = z.infer<typeof UpdateDraftSchema>;

export const PostIdSchema = z.uuid();
export const PostTimestampSchema = z.iso.datetime({ precision: 3 });
const postFields = {
  ...draftContent,
  slug: PostSlugSchema,
  id: PostIdSchema,
  createdAt: PostTimestampSchema,
  updatedAt: PostTimestampSchema,
};

export const DraftPostSchema = z.strictObject({
  ...postFields,
  status: z.literal("draft"),
  publishedAt: z.null(),
});
export const PublishedPostSchema = z.strictObject({
  ...postFields,
  status: z.literal("published"),
  publishedAt: PostTimestampSchema,
});

export const PostSchema = z.discriminatedUnion("status", [DraftPostSchema, PublishedPostSchema]);
export type Post = z.infer<typeof PostSchema>;

export const PostListItemSchema = z.discriminatedUnion("status", [
  DraftPostSchema.omit({ body: true }),
  PublishedPostSchema.omit({ body: true }),
]);
export type PostListItem = z.infer<typeof PostListItemSchema>;

export const PaginationQuerySchema = z.strictObject({
  page: z
    .string()
    .regex(/^[1-9][0-9]{0,8}$/)
    .transform(Number)
    .prefault("1")
    .meta({ default: "1", description: "Canonical decimal string from 1 to 999999999." }),
  limit: z
    .string()
    .regex(/^(?:[1-9]|[1-4][0-9]|50)$/)
    .transform(Number)
    .prefault("10")
    .meta({ default: "10", description: "Canonical decimal string from 1 to 50." }),
});
export type PaginationQuery = z.input<typeof PaginationQuerySchema>;
export type Pagination = z.infer<typeof PaginationQuerySchema>;

export const PaginationMetadataSchema = z.strictObject({
  page: z.number().int().min(1).max(999_999_999),
  limit: z.number().int().min(1).max(50),
  total: z.number().int().nonnegative(),
});
export type PaginationMetadata = z.infer<typeof PaginationMetadataSchema>;

export const PostListSchema = z.strictObject({
  data: z.array(PostListItemSchema),
  pagination: PaginationMetadataSchema,
});
export type PostList = z.infer<typeof PostListSchema>;
