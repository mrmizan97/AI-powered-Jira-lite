import { ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import { IsOptional, IsUUID, ValidateIf } from 'class-validator';
import { CreateIssueDto } from './create-issue.dto';

/**
 * Editable issue fields. projectId and the board position are intentionally NOT
 * here: moving an issue between projects isn't a thing yet, and reordering goes
 * through the dedicated /move endpoint so status + position change atomically.
 *
 * assigneeId is overridden so it can be explicitly set to null to unassign.
 */
export class UpdateIssueDto extends PartialType(
  PickType(CreateIssueDto, [
    'title',
    'description',
    'status',
    'priority',
    'dueDate',
  ] as const),
) {
  @ApiPropertyOptional({
    nullable: true,
    description: 'Membership id to assign to, or null to unassign.',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  assigneeId?: string | null;
}
