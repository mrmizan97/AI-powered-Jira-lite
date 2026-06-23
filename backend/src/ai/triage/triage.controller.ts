import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { TriageIssueDto } from './dto/triage-issue.dto';
import { TriageService } from './triage.service';

/**
 * AI triage (M5, FR-AI-2). Returns an advisory priority + label suggestion for
 * an issue; the client applies it only if the user accepts.
 */
@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('ai/triage')
export class TriageController {
  constructor(private readonly triage: TriageService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Suggest a priority and labels for an issue' })
  suggest(@Body() dto: TriageIssueDto) {
    return this.triage.suggest(dto.title, dto.description);
  }
}
