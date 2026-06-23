import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  MessageEvent,
  Post,
  Query,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Observable, from, map } from 'rxjs';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { Role } from '../../core/rbac/role.enum';
import { Roles } from '../../core/rbac/roles.decorator';
import { RolesGuard } from '../../core/rbac/roles.guard';
import { AgentService } from './agent.service';
import { RunAgentDto } from './dto/run-agent.dto';

/**
 * The RBAC-aware agent (M7, FR-AI-4). Any authenticated member can run it, but
 * each tool it calls is gated by that member's own role — so the agent never
 * exceeds the caller's authority. Every action is audited and Admin-readable.
 */
@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('ai/agent')
export class AgentController {
  constructor(private readonly agent: AgentService) {}

  @Post('run')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Run the agent toward a goal (acts as you)' })
  run(@Body() dto: RunAgentDto) {
    return this.agent.run(dto.goal);
  }

  @Sse('run/stream')
  @ApiOperation({ summary: 'Run the agent, streaming each step over SSE' })
  stream(@Query() dto: RunAgentDto): Observable<MessageEvent> {
    return from(this.agent.stream(dto.goal)).pipe(
      map((event) => ({ type: event.type, data: JSON.stringify(event) })),
    );
  }

  @Get('actions')
  @Roles(Role.Owner, Role.Admin)
  @ApiOperation({ summary: 'Read the agent action audit log (Owner/Admin)' })
  actions() {
    return this.agent.recentActions();
  }
}
