import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectTenantRepo } from '../../core/tenancy/tenant-repository.provider';
import { TenantScopedRepository } from '../../core/tenancy/tenant-scoped.repository';
import { Role } from '../../core/rbac/role.enum';
import { Membership } from '../entities/membership.entity';

/**
 * Org membership administration (SRS: FR-TEN-4). Tenant-scoped throughout, with
 * a guard against removing or demoting the org's last Owner.
 */
@Injectable()
export class MembersService {
  constructor(
    @InjectTenantRepo(Membership)
    private readonly memberships: TenantScopedRepository<Membership>,
  ) {}

  list(): Promise<Membership[]> {
    return this.memberships.find({
      relations: { user: true },
      order: { createdAt: 'ASC' },
    });
  }

  async updateRole(membershipId: string, role: Role): Promise<Membership> {
    const membership = await this.memberships.findOneOrFail({
      where: { id: membershipId },
    });
    if (membership.role === Role.Owner && role !== Role.Owner) {
      await this.assertNotLastOwner();
    }
    membership.role = role;
    return this.memberships.save(membership);
  }

  async remove(membershipId: string): Promise<void> {
    const membership = await this.memberships.findOneOrFail({
      where: { id: membershipId },
    });
    if (membership.role === Role.Owner) {
      await this.assertNotLastOwner();
    }
    await this.memberships.deleteById(membershipId);
  }

  private async assertNotLastOwner(): Promise<void> {
    const owners = await this.memberships.count({ role: Role.Owner });
    if (owners <= 1) {
      throw new BadRequestException(
        'An organization must keep at least one Owner',
      );
    }
  }
}
