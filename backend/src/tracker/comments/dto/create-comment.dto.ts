import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class CreateCommentDto {
  @ApiProperty({ example: 'Reproduced on iOS Safari — looking into it.' })
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  body!: string;
}
