import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { tenantRepositoryProvider } from '../../core/tenancy/tenant-repository.provider';
import { Membership } from '../entities/membership.entity';
import { MembersController } from './members.controller';
import { MembersService } from './members.service';

@Module({
  imports: [TypeOrmModule.forFeature([Membership])],
  controllers: [MembersController],
  providers: [MembersService, tenantRepositoryProvider(Membership)],
})
export class MembersModule {}
