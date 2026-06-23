import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

/**
 * A natural-language question to answer from the workspace (M6, FR-AI-3.4).
 * Bounded length is the first line of AI input validation (FR-AI-10).
 */
export class AskRagDto {
  @ApiProperty({ example: 'What overdue bugs are assigned to the platform team?' })
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  question!: string;
}
