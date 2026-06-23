import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { LlmProvider } from '../provider.enum';

export class UpsertAiProviderConfigDto {
  @ApiProperty({ enum: LlmProvider, example: LlmProvider.Anthropic })
  @IsEnum(LlmProvider)
  provider!: LlmProvider;

  @ApiProperty({
    description: 'The provider API key. Stored encrypted; never returned.',
    example: 'sk-...',
  })
  @IsString()
  @MinLength(8)
  @MaxLength(400)
  apiKey!: string;

  @ApiPropertyOptional({
    description: 'Model override; omit to use the provider default.',
    example: 'claude-opus-4-8',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;

  @ApiPropertyOptional({
    description:
      'Base URL for OpenAI-compatible providers (Groq, OpenRouter, local Ollama, …).',
    example: 'https://api.groq.com/openai/v1',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  baseUrl?: string;
}
