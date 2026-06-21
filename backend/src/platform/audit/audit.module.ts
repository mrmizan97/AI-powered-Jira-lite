import { Module, Provider } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppRole } from '../../core/config/env.validation';
import { AUDIT_QUEUE } from './audit-event';
import { AuditController } from './audit.controller';
import { AuditProcessor } from './audit.processor';
import { AuditService } from './audit.service';
import { AuditLog } from './entities/audit-log.entity';

// Producers (AuditService) run everywhere; the processor only runs where this
// process plays the worker role, so an api-only node doesn't drain the queue.
// APP_ROLE is set before the process starts (compose/prod), so reading it here
// is safe; an unset role (e.g. the e2e) defaults to running the processor.
const providers: Provider[] = [AuditService];
if ((process.env.APP_ROLE ?? AppRole.All) !== AppRole.Api) {
  providers.push(AuditProcessor);
}

/**
 * Platform audit log (SRS: FR-PLAT-4). Exports AuditService so any module can
 * record events; the processor consumes the queue on whichever node runs it.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLog]),
    BullModule.registerQueue({ name: AUDIT_QUEUE }),
  ],
  controllers: [AuditController],
  providers,
  exports: [AuditService],
})
export class AuditModule {}
