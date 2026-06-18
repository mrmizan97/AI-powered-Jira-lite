import { Global, Module } from '@nestjs/common';
import { TenantContext } from './tenant-context';

/**
 * Makes the request-scoped {@link TenantContext} injectable everywhere without
 * re-importing. Feature modules add their own tenant-scoped repositories via
 * `tenantRepositoryProvider(Entity)`.
 */
@Global()
@Module({
  providers: [TenantContext],
  exports: [TenantContext],
})
export class TenancyModule {}
