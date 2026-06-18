import { NotFoundException } from '@nestjs/common';
import {
  DeepPartial,
  FindManyOptions,
  FindOneOptions,
  FindOptionsWhere,
  ObjectLiteral,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import { TenantContext } from './tenant-context';

/** Entities usable with a tenant-scoped repository must carry an orgId. */
export type TenantScoped = ObjectLiteral & { orgId: string };

/**
 * Wraps a TypeORM repository so that EVERY read and write is constrained to the
 * current tenant's orgId (SRS: FR-TEN-6). The orgId comes from the request-scoped
 * TenantContext, never from caller input — so cross-tenant access is structurally
 * impossible, not merely filtered by convention.
 *
 * Provide one per entity via {@link tenantRepositoryProvider}.
 */
export class TenantScopedRepository<T extends TenantScoped> {
  constructor(
    private readonly repo: Repository<T>,
    private readonly tenant: TenantContext,
  ) {}

  /** Raw orgId for callers that need it (e.g. building child rows). */
  get orgId(): string {
    return this.tenant.orgId;
  }

  /** The underlying repo — escape hatch; prefer the scoped methods. */
  get manager() {
    return this.repo.manager;
  }

  private scopedWhere(
    where?: FindOptionsWhere<T> | FindOptionsWhere<T>[],
  ): FindOptionsWhere<T> | FindOptionsWhere<T>[] {
    const org = { orgId: this.tenant.orgId } as FindOptionsWhere<T>;
    if (Array.isArray(where)) {
      return where.map((w) => ({ ...w, ...org }));
    }
    return { ...(where ?? {}), ...org };
  }

  find(options: FindManyOptions<T> = {}): Promise<T[]> {
    return this.repo.find({
      ...options,
      where: this.scopedWhere(options.where as FindOptionsWhere<T>),
    });
  }

  findOne(options: FindOneOptions<T>): Promise<T | null> {
    return this.repo.findOne({
      ...options,
      where: this.scopedWhere(options.where as FindOptionsWhere<T>),
    });
  }

  async findOneOrFail(options: FindOneOptions<T>): Promise<T> {
    const found = await this.findOne(options);
    if (!found) {
      throw new NotFoundException('Resource not found');
    }
    return found;
  }

  findById(id: string): Promise<T | null> {
    return this.findOne({ where: { id } as unknown as FindOptionsWhere<T> });
  }

  count(where?: FindOptionsWhere<T>): Promise<number> {
    return this.repo.count({ where: this.scopedWhere(where) });
  }

  /** Builds an entity with the tenant's orgId forced on. */
  create(data: DeepPartial<Omit<T, 'orgId'>>): T {
    return this.repo.create({
      ...(data as DeepPartial<T>),
      orgId: this.tenant.orgId,
    });
  }

  /** Persists, forcing the tenant's orgId so a row can't be written elsewhere. */
  save(entity: DeepPartial<Omit<T, 'orgId'>>): Promise<T> {
    return this.repo.save({
      ...(entity as DeepPartial<T>),
      orgId: this.tenant.orgId,
    } as DeepPartial<T>);
  }

  async deleteById(id: string): Promise<void> {
    await this.repo.delete({
      id,
      orgId: this.tenant.orgId,
    } as unknown as FindOptionsWhere<T>);
  }

  /** Query builder pre-filtered to the tenant; `alias`.org_id is already bound. */
  qb(alias: string): SelectQueryBuilder<T> {
    return this.repo
      .createQueryBuilder(alias)
      .where(`${alias}.org_id = :orgId`, { orgId: this.tenant.orgId });
  }
}
