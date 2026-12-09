import { Inject, Injectable } from "@nestjs/common";
import {
  CreateDraftSchema,
  PostIdSchema,
  PostTimestampSchema,
  UpdateDraftSchema,
  type Pagination,
  type PostStatus,
} from "@publication-hub/contracts";
import { ApiError } from "../errors/api-error.ts";
import { postDto, postListDto } from "./posts.dto.ts";
import { PostsRepository, type PostRecord, type PostsTransaction } from "./posts.repository.ts";

function requirePost(post: PostRecord | undefined): PostRecord {
  if (!post) throw new ApiError("POST_NOT_FOUND");
  return post;
}

function requireWrite<T>(result: T | undefined): T {
  if (!result) throw new ApiError("POST_STATE_CONFLICT");
  return result;
}

@Injectable()
export class PostsService {
  private readonly posts: PostsRepository;

  constructor(@Inject(PostsRepository) posts: PostsRepository) {
    this.posts = posts;
  }

  async createDraft(input: unknown) {
    const draft = CreateDraftSchema.parse(input, { reportInput: true });
    const post = await this.posts.insertDraft(draft);
    if (!post) throw new ApiError("SLUG_CONFLICT");
    return postDto(post);
  }

  async seedSample(input: unknown, publish: boolean): Promise<void> {
    const draft = CreateDraftSchema.parse(input, { reportInput: true });
    await this.posts.withSeedTransaction(async (tx) => {
      const post = await this.posts.insertDraft(draft, tx);
      if (!post) return;
      if (publish) await this.publishValidatedDraft(tx, post);
    });
  }

  async getById(id: string) {
    return postDto(requirePost(await this.posts.findById(PostIdSchema.parse(id))));
  }

  async getPublishedBySlug(slug: string) {
    return postDto(requirePost(await this.posts.findPublishedBySlug(slug)));
  }

  async listPublished(pagination: Pagination) {
    const { items, total } = await this.posts.listPublished(pagination);
    return postListDto(items, { ...pagination, total });
  }

  async listAll(pagination: Pagination) {
    const { items, total } = await this.posts.listAll(pagination);
    return postListDto(items, { ...pagination, total });
  }

  async updateDraft(id: string, input: unknown, expectedUpdatedAt: string) {
    const draft = UpdateDraftSchema.parse(input, { reportInput: true });
    return this.mutate(id, "draft", expectedUpdatedAt, async (tx) =>
      postDto(requireWrite(await this.posts.updateDraft(tx, id, draft))),
    );
  }

  async deleteDraft(id: string, expectedUpdatedAt: string): Promise<void> {
    await this.mutate(id, "draft", expectedUpdatedAt, async (tx) => {
      requireWrite(await this.posts.deleteDraft(tx, id));
    });
  }

  async publishDraft(id: string, expectedUpdatedAt: string) {
    return this.mutate(id, "draft", expectedUpdatedAt, (tx, post) =>
      this.publishValidatedDraft(tx, post),
    );
  }

  private async publishValidatedDraft(
    tx: PostsTransaction,
    { id, title, slug, summary, body }: PostRecord,
  ) {
    CreateDraftSchema.parse({ title, slug, summary, body }, { reportInput: true });
    return postDto(requireWrite(await this.posts.publishDraft(tx, id)));
  }

  async unpublishPost(id: string, expectedUpdatedAt: string) {
    return this.mutate(id, "published", expectedUpdatedAt, async (tx) =>
      postDto(requireWrite(await this.posts.unpublishPost(tx, id))),
    );
  }

  private mutate<T>(
    id: string,
    startingStatus: PostStatus,
    expectedUpdatedAt: string,
    operation: (tx: PostsTransaction, post: PostRecord) => Promise<T>,
  ) {
    const validatedId = PostIdSchema.parse(id);
    const expected = PostTimestampSchema.parse(expectedUpdatedAt);
    return this.posts.withLockedPost(validatedId, (current, tx) => {
      const post = requirePost(current);
      if (post.status !== startingStatus || post.updatedAt.toISOString() !== expected) {
        throw new ApiError("POST_STATE_CONFLICT");
      }
      return operation(tx, post);
    });
  }
}
