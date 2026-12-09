import { Inject, Injectable } from "@nestjs/common";
import type { CreateDraft, Pagination, UpdateDraft } from "@publication-hub/contracts";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { DatabaseService } from "../database/database.module.ts";
import { posts } from "../database/schema.ts";
import { observeDatabase } from "../observability/database-logging.ts";

const summaryFields = {
  id: posts.id,
  title: posts.title,
  slug: posts.slug,
  summary: posts.summary,
  status: posts.status,
  createdAt: posts.createdAt,
  updatedAt: posts.updatedAt,
  publishedAt: posts.publishedAt,
};
const detailFields = { ...summaryFields, body: posts.body };
const published = eq(posts.status, "published");
// Keep the millisecond value exposed by the DTO strictly increasing for each accepted write.
const writeTime = sql<Date>`greatest(
  date_trunc('milliseconds', statement_timestamp()),
  date_trunc('milliseconds', ${posts.updatedAt}) + interval '1 millisecond'
)`;

export type PostRecord = typeof posts.$inferSelect;
export type PostSummaryRecord = Omit<PostRecord, "body">;
export type PostsTransaction = Pick<DatabaseService["db"], "insert" | "update" | "delete">;

@Injectable()
export class PostsRepository {
  private readonly database: DatabaseService;

  constructor(@Inject(DatabaseService) database: DatabaseService) {
    this.database = database;
  }

  async insertDraft(
    input: CreateDraft,
    tx?: Pick<PostsTransaction, "insert">,
  ): Promise<PostRecord | undefined> {
    return observeDatabase("posts.createDraft", async () => {
      const [post] = await (tx ?? this.database.db)
        .insert(posts)
        .values({ ...input, status: "draft", publishedAt: null })
        .onConflictDoNothing({ target: posts.slug })
        .returning(detailFields);
      return post;
    });
  }

  async findById(id: string): Promise<PostRecord | undefined> {
    return observeDatabase("posts.findById", async () => {
      const [post] = await this.database.db
        .select(detailFields)
        .from(posts)
        .where(eq(posts.id, id));
      return post;
    });
  }

  async findPublishedBySlug(slug: string): Promise<PostRecord | undefined> {
    return observeDatabase("posts.findPublishedBySlug", async () => {
      const [post] = await this.database.db
        .select(detailFields)
        .from(posts)
        .where(and(published, eq(posts.slug, slug)));
      return post;
    });
  }

  listPublished(pagination: Pagination) {
    return this.list(pagination, "published");
  }

  listAll(pagination: Pagination) {
    return this.list(pagination, "all");
  }

  /** Count and data share the same snapshot so concurrent writes cannot skew pagination. */
  private list({ page, limit }: Pagination, scope: "published" | "all") {
    const filter = scope === "published" ? published : undefined;
    const orderedAt = scope === "published" ? posts.publishedAt : posts.updatedAt;
    return observeDatabase(scope === "published" ? "posts.listPublished" : "posts.listAll", () =>
      this.database.db.transaction(
        async (tx) => {
          const [{ total }] = await tx.select({ total: count() }).from(posts).where(filter);
          const items = await tx
            .select(summaryFields)
            .from(posts)
            .where(filter)
            .orderBy(desc(orderedAt), desc(posts.id))
            .limit(limit)
            .offset((page - 1) * limit);
          return { items, total };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      ),
    );
  }

  withSeedTransaction(operation: (tx: PostsTransaction) => Promise<void>) {
    return observeDatabase("posts.seedSample", () => this.database.db.transaction(operation));
  }

  withLockedPost<T>(
    id: string,
    operation: (post: PostRecord | undefined, tx: PostsTransaction) => Promise<T>,
  ) {
    return observeDatabase("posts.lockMutation", () =>
      this.database.db.transaction(
        async (tx) => {
          const [post] = await tx
            .select(detailFields)
            .from(posts)
            .where(eq(posts.id, id))
            .for("update");
          return operation(post, tx);
        },
        { isolationLevel: "read committed" },
      ),
    );
  }

  async updateDraft(
    tx: PostsTransaction,
    id: string,
    { title, summary, body }: UpdateDraft,
  ): Promise<PostRecord | undefined> {
    return observeDatabase("posts.updateDraft", async () => {
      const [post] = await tx
        .update(posts)
        .set({ title, summary, body, updatedAt: writeTime })
        .where(and(eq(posts.id, id), eq(posts.status, "draft")))
        .returning(detailFields);
      return post;
    });
  }

  async deleteDraft(tx: PostsTransaction, id: string): Promise<{ id: string } | undefined> {
    return observeDatabase("posts.deleteDraft", async () => {
      const [deleted] = await tx
        .delete(posts)
        .where(and(eq(posts.id, id), eq(posts.status, "draft")))
        .returning({ id: posts.id });
      return deleted;
    });
  }

  async publishDraft(tx: PostsTransaction, id: string): Promise<PostRecord | undefined> {
    return observeDatabase("posts.publishDraft", async () => {
      const [post] = await tx
        .update(posts)
        .set({ status: "published", updatedAt: writeTime, publishedAt: writeTime })
        .where(and(eq(posts.id, id), eq(posts.status, "draft")))
        .returning(detailFields);
      return post;
    });
  }

  async unpublishPost(tx: PostsTransaction, id: string): Promise<PostRecord | undefined> {
    return observeDatabase("posts.unpublishPost", async () => {
      const [post] = await tx
        .update(posts)
        .set({ status: "draft", updatedAt: writeTime, publishedAt: null })
        .where(and(eq(posts.id, id), published))
        .returning(detailFields);
      return post;
    });
  }
}
