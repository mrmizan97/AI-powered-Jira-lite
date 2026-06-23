import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiBudget } from './entities/ai-budget.entity';
import { UsageCounter } from './entities/usage-counter.entity';
import { AiBudgetService } from './ai-budget.service';
import { MeteringController } from './metering.controller';
import { MeteringService } from './metering.service';

/**
 * Usage metering + AI budgets (M8, FR-PLAT-2/3). Global so the AI chokepoint
 * ({@link import('../../ai/llm/llm.service').LlmService}) can meter token spend
 * and enforce budgets without a circular module import.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([UsageCounter, AiBudget])],
  controllers: [MeteringController],
  providers: [MeteringService, AiBudgetService],
  exports: [MeteringService, AiBudgetService],
})
export class MeteringModule {}
