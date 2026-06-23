import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { Role } from '../../core/rbac/role.enum';
import { Roles } from '../../core/rbac/roles.decorator';
import { RolesGuard } from '../../core/rbac/roles.guard';
import { UpsertAiProviderConfigDto } from './dto/upsert-ai-provider-config.dto';
import { LlmConfigService } from './llm-config.service';
import { LlmService } from './llm.service';

/**
 * Manage the org's AI provider (bring-your-own-key) and verify it works. The
 * key is write-only — GET never returns it, only a masked hint.
 */
@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('ai/config')
export class AiConfigController {
  constructor(
    private readonly config: LlmConfigService,
    private readonly llm: LlmService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Show the org’s AI provider config (key masked)' })
  view() {
    return this.config.view();
  }

  @Put()
  @Roles(Role.Owner, Role.Admin)
  @ApiOperation({ summary: 'Set the org’s AI provider + key (Owner/Admin)' })
  upsert(@Body() dto: UpsertAiProviderConfigDto) {
    return this.config.upsert(dto);
  }

  @Delete()
  @Roles(Role.Owner, Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Clear the org’s AI provider config (Owner/Admin)' })
  remove() {
    return this.config.remove();
  }

  @Post('test')
  @Roles(Role.Owner, Role.Admin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Send a tiny prompt to verify the provider + key (Owner/Admin)',
  })
  test() {
    return this.llm.test();
  }
}
