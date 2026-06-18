import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class AddTeamMemberDto {
  @ApiProperty({ description: 'Membership id of a member in this org.' })
  @IsUUID()
  membershipId!: string;
}
