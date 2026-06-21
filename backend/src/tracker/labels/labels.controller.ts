import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../core/auth/jwt-auth.guard';
import { Role } from '../../core/rbac/role.enum';
import { Roles } from '../../core/rbac/roles.decorator';
import { RolesGuard } from '../../core/rbac/roles.guard';
import { CreateLabelDto } from './dto/create-label.dto';
import { LabelsService } from './labels.service';

@ApiTags('labels')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('labels')
export class LabelsController {
  constructor(private readonly labels: LabelsService) {}

  @Post()
  @Roles(Role.Owner, Role.Admin)
  @ApiOperation({ summary: 'Create a label (Owner/Admin)' })
  create(@Body() dto: CreateLabelDto) {
    return this.labels.create(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List the org’s labels' })
  list() {
    return this.labels.list();
  }

  @Delete(':id')
  @Roles(Role.Owner, Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a label (Owner/Admin)' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.labels.remove(id);
  }
}
