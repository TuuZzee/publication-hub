import { Module, type DynamicModule } from "@nestjs/common";
import { AdminPostsController } from "./admin-posts.controller.ts";
import { PostsRepository } from "./posts.repository.ts";
import { PostsService } from "./posts.service.ts";
import { PublicPostsController } from "./public-posts.controller.ts";

@Module({
  controllers: [PublicPostsController, AdminPostsController],
  providers: [PostsRepository, PostsService],
  exports: [PostsService],
})
export class PostsModule {
  static register(database: DynamicModule, auth: DynamicModule): DynamicModule {
    return { module: PostsModule, imports: [database, auth] };
  }
}
