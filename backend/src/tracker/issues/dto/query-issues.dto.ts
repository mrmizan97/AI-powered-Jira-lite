import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { IssuePriority } from '../../issue-priority.enum';
import { IssueStatus } from '../../issue-status.enum';

/**
 * Filter/search params for the issue list (SRS: FR-CORE-7). projectId is required
 * so a query is always scoped to one board; everything else narrows it.
 */
export class QueryIssuesDto {
  @ApiPropertyOptional({ description: 'Restrict to one project.' })
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @ApiPropertyOptional({ enum: IssueStatus })
  @IsOptional()
  @IsEnum(IssueStatus)
  status?: IssueStatus;

  @ApiPropertyOptional({ enum: IssuePriority })
  @IsOptional()
  @IsEnum(IssuePriority)
  priority?: IssuePriority;

  @ApiPropertyOptional({ description: 'Assignee membership id.' })
  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @ApiPropertyOptional({ description: 'Only issues carrying this label.' })
  @IsOptional()
  @IsUUID()
  labelId?: string;

  @ApiPropertyOptional({ description: 'Free-text match on title/description.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;
}
