import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  MessageEvent,
  Post,
  Query,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Observable, from, mergeMap } from 'rxjs';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { Role } from '../../core/rbac/role.enum';
import { Roles } from '../../core/rbac/roles.decorator';
import { RolesGuard } from '../../core/rbac/roles.guard';
import { CurrentTenant } from '../../core/tenancy/current-tenant.decorator';
import { TenantPrincipal } from '../../core/tenancy/tenant-principal';
import { AskRagDto } from './dto/ask-rag.dto';
import { RagBackfillService } from './rag-backfill.service';
import { RagService } from './rag.service';

/**
 * "Ask your workspace" (M6, FR-AI-3.4). Answers are grounded in the caller's own
 * data and always scoped to their org from the token. The SSE endpoint emits the
 * citations first, then the answer, matching the read-path protocol in the
 * architecture (§6.3).
 */
@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('ai/rag')
export class RagController {
  constructor(
    private readonly rag: RagService,
    private readonly backfill: RagBackfillService,
  ) {}

  @Post('ask')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ask a question answered from your workspace data' })
  ask(@CurrentTenant() me: TenantPrincipal, @Body() dto: AskRagDto) {
    return this.rag.ask(me.orgId, dto.question);
  }

  @Sse('ask/stream')
  @ApiOperation({ summary: 'Ask, streamed over SSE (citations event, then answer)' })
  stream(
    @CurrentTenant() me: TenantPrincipal,
    @Query() dto: AskRagDto,
  ): Observable<MessageEvent> {
    return from(this.rag.ask(me.orgId, dto.question)).pipe(
      mergeMap((res) => [
        {
          type: 'citations',
          data: JSON.stringify({ citations: res.citations, cached: res.cached }),
        },
        { type: 'answer', data: JSON.stringify({ answer: res.answer }) },
      ]),
    );
  }

  @Post('reindex')
  @Roles(Role.Owner, Role.Admin)
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Re-index all issues and comments (Owner/Admin)' })
  reindex(@CurrentTenant() me: TenantPrincipal) {
    return this.backfill.backfill(me.orgId);
  }
}
