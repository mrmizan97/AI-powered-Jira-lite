import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * An issue to triage (M5, FR-AI-2). Title is required; description is optional
 * but improves the suggestion. Bounds are AI input validation (FR-AI-10).
 */
export class TriageIssueDto {
  @ApiProperty({ example: 'Checkout button does nothing on mobile' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  description?: string;
}
