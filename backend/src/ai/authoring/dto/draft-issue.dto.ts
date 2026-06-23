import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

/**
 * A rough idea to expand into a full issue (M5, FR-AI-1). Bounded length is the
 * first line of AI input validation (FR-AI-10) — long enough for a real thought,
 * short enough to keep the prompt cheap and bounded.
 */
export class DraftIssueDto {
  @ApiProperty({
    example: 'checkout button does nothing on mobile safari',
    description: 'A one-liner describing the issue to draft.',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  idea!: string;
}
