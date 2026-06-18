import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsOptional } from 'class-validator';
import { Role } from '../../../core/rbac/role.enum';

export class CreateInviteDto {
  @ApiProperty({ example: 'grace@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ enum: Role, default: Role.Member, required: false })
  @IsOptional()
  @IsEnum(Role)
  role: Role = Role.Member;
}
