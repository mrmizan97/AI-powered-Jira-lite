import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { tenantRepositoryProvider } from '../../core/tenancy/tenant-repository.provider';
import { Membership } from '../entities/membership.entity';
import { TeamMember } from '../entities/team-member.entity';
import { Team } from '../entities/team.entity';
import { TeamsController } from './teams.controller';
import { TeamsService } from './teams.service';

@Module({
  imports: [TypeOrmModule.forFeature([Team, TeamMember, Membership])],
  controllers: [TeamsController],
  providers: [
    TeamsService,
    tenantRepositoryProvider(Team),
    tenantRepositoryProvider(TeamMember),
    tenantRepositoryProvider(Membership),
  ],
})
export class TeamsModule {}
