import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNumber } from 'class-validator';
import { IssueStatus } from '../../issue-status.enum';

/**
 * Drag-and-drop payload (SRS: FR-CORE-4). The client picks a `position` between
 * the two cards it was dropped between (a midpoint), so reordering touches a
 * single row. `status` is the target column — dropping into another column both
 * moves and reorders in one go.
 */
export class MoveIssueDto {
  @ApiProperty({ enum: IssueStatus, description: 'Target column.' })
  @IsEnum(IssueStatus)
  status!: IssueStatus;

  @ApiProperty({
    example: 1500.5,
    description: 'Sort key within the target column (a midpoint between neighbours).',
  })
  @IsNumber()
  position!: number;
}
