import { PartialType, PickType } from '@nestjs/swagger';
import { CreateProjectDto } from './create-project.dto';

/**
 * A project's name/description are editable after creation; its key and owning
 * team are fixed (changing a key would silently rewrite every card's label), so
 * they're deliberately excluded.
 */
export class UpdateProjectDto extends PartialType(
  PickType(CreateProjectDto, ['name', 'description'] as const),
) {}
