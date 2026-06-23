import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

/**
 * A natural-language goal for the agent (M7, FR-AI-4). Bounded length is AI input
 * validation (FR-AI-10). The agent acts only within the caller's permissions.
 */
export class RunAgentDto {
  @ApiProperty({
    example: 'Find open bugs in the Web project and assign them to me',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  goal!: string;
}
