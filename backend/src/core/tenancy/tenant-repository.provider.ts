import { Inject, Provider } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TenantContext } from './tenant-context';
import { TenantScoped, TenantScopedRepository } from './tenant-scoped.repository';

/** A tenant-scoped entity class (constructor function with a name). */
type EntityClass = new (...args: never[]) => TenantScoped;

/** Stable DI token for a given entity's tenant-scoped repository. */
export function tenantRepositoryToken(entity: EntityClass): string {
  return `TENANT_REPO_${entity.name}`;
}

/**
 * Builds a request-scoped provider that yields a {@link TenantScopedRepository}
 * for `entity`, wired to the entity's TypeORM repo and the request's tenant.
 * Register in a feature module's `providers`, then inject with
 * `@InjectTenantRepo(Entity)`.
 */
export function tenantRepositoryProvider(entity: EntityClass): Provider {
  return {
    provide: tenantRepositoryToken(entity),
    useFactory: (repo: Repository<TenantScoped>, tenant: TenantContext) =>
      new TenantScopedRepository(repo, tenant),
    inject: [getRepositoryToken(entity), TenantContext],
  };
}

/** Param/property decorator counterpart to {@link tenantRepositoryProvider}. */
export const InjectTenantRepo = (entity: EntityClass) =>
  Inject(tenantRepositoryToken(entity));
