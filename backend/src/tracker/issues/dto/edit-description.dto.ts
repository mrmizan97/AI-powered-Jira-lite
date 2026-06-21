import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

/**
 * Collaborative description edit (SRS: FR-RT-5). `baseVersion` is the version the
 * editor started from; the server rejects the write if it's stale so concurrent
 * editors don't clobber each other.
 */
export class EditDescriptionDto {
  @ApiProperty({ description: 'The full new description body.' })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  body?: string;

  @ApiProperty({ example: 3, description: 'Version this edit was based on.' })
  @IsInt()
  @Min(0)
  baseVersion!: number;
}
