import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  CreateDraftSchema,
  PaginationQuerySchema,
  PostIdSchema,
  PostTimestampSchema,
  UpdateDraftSchema,
  type CreateDraft,
  type Pagination,
  type UpdateDraft,
} from "@publication-hub/contracts";
import { AdminSessionGuard, CsrfGuard } from "../auth/guards.ts";
import { ZodValidationPipe } from "../errors/zod-validation.ts";
import { PostsService } from "./posts.service.ts";

const revisionHeader = "x-expected-updated-at";
const idPipe = new ZodValidationPipe(PostIdSchema);

@Controller("admin/posts")
@UseGuards(AdminSessionGuard, CsrfGuard)
export class AdminPostsController {
  constructor(@Inject(PostsService) private readonly posts: PostsService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query(new ZodValidationPipe(PaginationQuerySchema)) pagination: Pagination) {
    return this.posts.listAll(pagination);
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  detail(@Param("id", idPipe) id: string) {
    return this.posts.getById(id);
  }

  @Post()
  @Header("Cache-Control", "no-store")
  create(@Body(new ZodValidationPipe(CreateDraftSchema)) draft: CreateDraft) {
    return this.posts.createDraft(draft);
  }

  @Patch(":id")
  @Header("Cache-Control", "no-store")
  update(
    @Param("id", idPipe) id: string,
    @Body(new ZodValidationPipe(UpdateDraftSchema)) draft: UpdateDraft,
    @Headers(revisionHeader) expected: unknown,
  ) {
    return this.posts.updateDraft(id, draft, PostTimestampSchema.parse(expected));
  }

  @Delete(":id")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  async delete(@Param("id", idPipe) id: string, @Headers(revisionHeader) expected: unknown) {
    await this.posts.deleteDraft(id, PostTimestampSchema.parse(expected));
  }

  @Post(":id/publish")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  publish(@Param("id", idPipe) id: string, @Headers(revisionHeader) expected: unknown) {
    return this.posts.publishDraft(id, PostTimestampSchema.parse(expected));
  }

  @Post(":id/unpublish")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  unpublish(@Param("id", idPipe) id: string, @Headers(revisionHeader) expected: unknown) {
    return this.posts.unpublishPost(id, PostTimestampSchema.parse(expected));
  }
}
