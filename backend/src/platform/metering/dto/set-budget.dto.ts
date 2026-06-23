import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Min } from 'class-validator';

/**
 * Set the org's monthly AI token budget (M8, FR-PLAT-3). Omit
 * `monthlyTokenLimit` to make the budget unlimited.
 */
export class SetBudgetDto {
  @ApiPropertyOptional({
    description: 'Max AI tokens per period. Omit for unlimited.',
    example: 1000000,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  monthlyTokenLimit?: number;
}
