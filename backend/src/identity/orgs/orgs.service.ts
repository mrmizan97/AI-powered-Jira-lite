import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TenantContext } from '../../core/tenancy/tenant-context';
import { Organization } from '../entities/organization.entity';

/**
 * The current organization (the tenant itself). Organization rows have no orgId
 * of their own, so this reads/writes only the tenant's own row via TenantContext.
 */
@Injectable()
export class OrgsService {
  constructor(
    private readonly tenant: TenantContext,
    @InjectRepository(Organization)
    private readonly orgs: Repository<Organization>,
  ) {}

  async current(): Promise<Organization> {
    const org = await this.orgs.findOne({ where: { id: this.tenant.orgId } });
    if (!org) {
      throw new NotFoundException('Organization not found');
    }
    return org;
  }

  async update(name: string): Promise<Organization> {
    const org = await this.current();
    org.name = name;
    return this.orgs.save(org);
  }
}
