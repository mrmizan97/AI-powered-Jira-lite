import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateOrgDto {
  @ApiProperty({ example: 'Analytical Engines Ltd' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;
}
