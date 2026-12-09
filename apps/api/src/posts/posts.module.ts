import { Module, type DynamicModule } from "@nestjs/common";
import { PostsRepository } from "./posts.repository.ts";
import { PostsService } from "./posts.service.ts";
import { PublicPostsController } from "./public-posts.controller.ts";

@Module({
  controllers: [PublicPostsController],
  providers: [PostsRepository, PostsService],
  exports: [PostsService],
})
export class PostsModule {
  static register(database: DynamicModule): DynamicModule {
    return { module: PostsModule, imports: [database] };
  }
}
