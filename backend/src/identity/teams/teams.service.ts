import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectTenantRepo } from '../../core/tenancy/tenant-repository.provider';
import { TenantScopedRepository } from '../../core/tenancy/tenant-scoped.repository';
import { Membership } from '../entities/membership.entity';
import { TeamMember } from '../entities/team-member.entity';
import { Team } from '../entities/team.entity';
import { CreateTeamDto } from './dto/create-team.dto';

/**
 * Team management (SRS: FR-TEN-5). Every query goes through tenant-scoped
 * repositories, so a team or membership from another org is unreachable —
 * the isolation is structural, not a manual `where orgId =`.
 */
@Injectable()
export class TeamsService {
  constructor(
    @InjectTenantRepo(Team) private readonly teams: TenantScopedRepository<Team>,
    @InjectTenantRepo(TeamMember)
    private readonly teamMembers: TenantScopedRepository<TeamMember>,
    @InjectTenantRepo(Membership)
    private readonly memberships: TenantScopedRepository<Membership>,
  ) {}

  async create(dto: CreateTeamDto): Promise<Team> {
    if (dto.parentId) {
      // Parent must exist in THIS org — scoped lookup enforces that.
      await this.teams.findOneOrFail({ where: { id: dto.parentId } });
    }
    return this.teams.save({ name: dto.name, parentId: dto.parentId ?? null });
  }

  list(): Promise<Team[]> {
    return this.teams.find({ order: { createdAt: 'ASC' } });
  }

  get(id: string): Promise<Team> {
    return this.teams.findOneOrFail({ where: { id } });
  }

  async remove(id: string): Promise<void> {
    await this.teams.findOneOrFail({ where: { id } });
    await this.teams.deleteById(id);
  }

  async addMember(teamId: string, membershipId: string): Promise<TeamMember> {
    await this.teams.findOneOrFail({ where: { id: teamId } });
    // The membership must belong to this org too (scoped) — blocks adding a
    // user from another tenant.
    await this.memberships.findOneOrFail({ where: { id: membershipId } });

    const existing = await this.teamMembers.findOne({
      where: { teamId, membershipId },
    });
    if (existing) {
      throw new BadRequestException('Member is already on this team');
    }
    return this.teamMembers.save({ teamId, membershipId });
  }

  async listMembers(teamId: string): Promise<TeamMember[]> {
    await this.teams.findOneOrFail({ where: { id: teamId } });
    return this.teamMembers.find({
      where: { teamId },
      relations: { membership: { user: true } },
    });
  }

  async removeMember(teamId: string, membershipId: string): Promise<void> {
    const link = await this.teamMembers.findOneOrFail({
      where: { teamId, membershipId },
    });
    await this.teamMembers.deleteById(link.id);
  }
}
