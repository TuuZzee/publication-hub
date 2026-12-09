import { Controller, Get, Header, Inject, Param, Query } from "@nestjs/common";
import { PaginationQuerySchema, PostSlugSchema, type Pagination } from "@publication-hub/contracts";
import { ZodValidationPipe } from "../errors/zod-validation.ts";
import { PostsService } from "./posts.service.ts";

@Controller("posts")
export class PublicPostsController {
  private readonly posts: PostsService;

  constructor(@Inject(PostsService) posts: PostsService) {
    this.posts = posts;
  }

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query(new ZodValidationPipe(PaginationQuerySchema)) pagination: Pagination) {
    return this.posts.listPublished(pagination);
  }

  @Get(":slug")
  @Header("Cache-Control", "no-store")
  detail(@Param("slug", new ZodValidationPipe(PostSlugSchema)) slug: string) {
    return this.posts.getPublishedBySlug(slug);
  }
}
