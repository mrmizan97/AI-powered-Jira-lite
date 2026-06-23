import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { AuthoringService } from './authoring.service';
import { DraftIssueDto } from './dto/draft-issue.dto';

/**
 * AI issue authoring (M5, FR-AI-1). Any authenticated member can draft an issue
 * from a one-liner; the draft is advisory — the client decides whether to create
 * the issue from it.
 */
@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('ai/authoring')
export class AuthoringController {
  constructor(private readonly authoring: AuthoringService) {}

  @Post('draft')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Draft an issue title + description from a one-liner' })
  draft(@Body() dto: DraftIssueDto) {
    return this.authoring.draft(dto.idea);
  }
}
