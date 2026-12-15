import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiCredentialIdSchema,
  CreateApiCredentialSchema,
  IssuedApiCredentialSchema,
  PaginationQuerySchema,
  type CreateApiCredential,
  type Pagination,
} from "@publication-hub/contracts";
import { AdminSessionGuard, CsrfGuard } from "../auth/guards.ts";
import { ApiError } from "../errors/api-error.ts";
import { ZodValidationPipe } from "../errors/zod-validation.ts";
import { ApiCredentialsRepository } from "./api-credentials.repository.ts";

@Controller("admin/integrations/credentials")
@UseGuards(AdminSessionGuard, CsrfGuard)
export class AdminCredentialsController {
  constructor(
    @Inject(ApiCredentialsRepository) private readonly credentials: ApiCredentialsRepository,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query(new ZodValidationPipe(PaginationQuerySchema)) pagination: Pagination) {
    return this.credentials.list(pagination);
  }

  @Post()
  @Header("Cache-Control", "no-store")
  async issue(@Body(new ZodValidationPipe(CreateApiCredentialSchema)) input: CreateApiCredential) {
    const { metadata, token } = await this.credentials.issue(input.expiresInDays, input.name);
    return IssuedApiCredentialSchema.parse({ credential: metadata, token });
  }

  @Post(":id/revoke")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  async revoke(@Param("id", new ZodValidationPipe(ApiCredentialIdSchema)) id: string) {
    if ((await this.credentials.revoke(id)) === "unknown") throw new ApiError("NOT_FOUND");
  }
}
