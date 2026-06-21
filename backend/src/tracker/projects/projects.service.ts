import { BadRequestException, Injectable } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { InjectTenantRepo } from '../../core/tenancy/tenant-repository.provider';
import { TenantScopedRepository } from '../../core/tenancy/tenant-scoped.repository';
import { Team } from '../../identity/entities/team.entity';
import { Project } from '../entities/project.entity';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';

/**
 * Projects (SRS: FR-CORE-1). Tenant-scoped throughout — a project, and the team
 * it belongs to, are only ever reachable within the caller's org.
 */
@Injectable()
export class ProjectsService {
  constructor(
    @InjectTenantRepo(Project)
    private readonly projects: TenantScopedRepository<Project>,
    @InjectTenantRepo(Team)
    private readonly teams: TenantScopedRepository<Team>,
  ) {}

  async create(dto: CreateProjectDto): Promise<Project> {
    // The owning team must exist in THIS org — scoped lookup blocks borrowing a
    // team id from another tenant.
    await this.teams.findOneOrFail({ where: { id: dto.teamId } });

    try {
      return await this.projects.save({
        name: dto.name,
        key: dto.key,
        teamId: dto.teamId,
        description: dto.description ?? null,
      });
    } catch (err) {
      // The (org_id, key) unique index — surface a clean 400 rather than a 500.
      if (err instanceof QueryFailedError) {
        throw new BadRequestException(`Project key "${dto.key}" is already in use`);
      }
      throw err;
    }
  }

  list(): Promise<Project[]> {
    return this.projects.find({ order: { createdAt: 'ASC' } });
  }

  get(id: string): Promise<Project> {
    return this.projects.findOneOrFail({ where: { id } });
  }

  async update(id: string, dto: UpdateProjectDto): Promise<Project> {
    const project = await this.projects.findOneOrFail({ where: { id } });
    return this.projects.save({ ...project, ...dto });
  }

  async remove(id: string): Promise<void> {
    await this.projects.findOneOrFail({ where: { id } });
    // Issues/comments/etc. cascade via FK ON DELETE CASCADE.
    await this.projects.deleteById(id);
  }
}
