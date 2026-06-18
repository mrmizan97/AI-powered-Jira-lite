import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class RefreshDto {
  @ApiProperty({ description: 'The refresh token returned by login/signup/refresh.' })
  @IsString()
  refreshToken!: string;
}
