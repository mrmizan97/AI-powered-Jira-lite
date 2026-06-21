import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class ApplyLabelDto {
  @ApiProperty({ description: 'Label id to apply to the issue.' })
  @IsUUID()
  labelId!: string;
}
