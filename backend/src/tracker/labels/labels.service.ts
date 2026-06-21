import { BadRequestException, Injectable } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { InjectTenantRepo } from '../../core/tenancy/tenant-repository.provider';
import { TenantScopedRepository } from '../../core/tenancy/tenant-scoped.repository';
import { Label } from '../entities/label.entity';
import { CreateLabelDto } from './dto/create-label.dto';

/**
 * Org-wide labels (SRS: FR-CORE-7). Names are unique per org, so the same
 * vocabulary is shared across every project in the tenant.
 */
@Injectable()
export class LabelsService {
  constructor(
    @InjectTenantRepo(Label)
    private readonly labels: TenantScopedRepository<Label>,
  ) {}

  async create(dto: CreateLabelDto): Promise<Label> {
    try {
      return await this.labels.save({
        name: dto.name,
        color: dto.color ?? '#888888',
      });
    } catch (err) {
      if (err instanceof QueryFailedError) {
        throw new BadRequestException(`Label "${dto.name}" already exists`);
      }
      throw err;
    }
  }

  list(): Promise<Label[]> {
    return this.labels.find({ order: { name: 'ASC' } });
  }

  async remove(id: string): Promise<void> {
    await this.labels.findOneOrFail({ where: { id } });
    // issue_labels rows referencing it cascade away via FK.
    await this.labels.deleteById(id);
  }
}
