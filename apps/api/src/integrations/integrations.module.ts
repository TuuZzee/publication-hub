import {
  Body,
  Controller,
  Header,
  Inject,
  Injectable,
  Module,
  Post,
  UseGuards,
  type CanActivate,
  type DynamicModule,
  type ExecutionContext,
} from "@nestjs/common";
import type { Request } from "express";
import { ApiError } from "../errors/api-error.ts";
import { PostsService } from "../posts/posts.service.ts";
import { ApiCredentialsRepository } from "./api-credentials.repository.ts";
import { draftCreationScope } from "./draft-scope.ts";
import { hashDraftToken, parseDraftBearer } from "./draft-token.ts";

@Injectable()
export class DraftCredentialGuard implements CanActivate {
  constructor(
    @Inject(ApiCredentialsRepository) private readonly credentials: ApiCredentialsRepository,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    const token = parseDraftBearer(request.headersDistinct);
    if (!token) throw new ApiError("INVALID_API_KEY");

    const scope = await this.credentials.findActiveScope(hashDraftToken(token));
    if (scope === undefined) throw new ApiError("INVALID_API_KEY");
    if (scope !== draftCreationScope) throw new ApiError("INSUFFICIENT_SCOPE");
    return true;
  }
}

@Controller("integrations/drafts")
@UseGuards(DraftCredentialGuard)
class IntegrationsController {
  constructor(@Inject(PostsService) private readonly posts: PostsService) {}

  @Post()
  @Header("Cache-Control", "no-store")
  createDraft(@Body() input: unknown) {
    return this.posts.createDraft(input);
  }
}

@Module({
  controllers: [IntegrationsController],
  providers: [ApiCredentialsRepository, DraftCredentialGuard],
})
export class IntegrationsModule {
  static register(database: DynamicModule, posts: DynamicModule): DynamicModule {
    return { module: IntegrationsModule, imports: [database, posts] };
  }
}
