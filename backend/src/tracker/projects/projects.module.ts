import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { tenantRepositoryProvider } from '../../core/tenancy/tenant-repository.provider';
import { Team } from '../../identity/entities/team.entity';
import { Project } from '../entities/project.entity';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';

@Module({
  imports: [TypeOrmModule.forFeature([Project, Team])],
  controllers: [ProjectsController],
  providers: [
    ProjectsService,
    tenantRepositoryProvider(Project),
    tenantRepositoryProvider(Team),
  ],
})
export class ProjectsModule {}
