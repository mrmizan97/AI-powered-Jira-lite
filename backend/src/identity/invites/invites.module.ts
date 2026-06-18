import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../../core/auth/auth.module';
import { tenantRepositoryProvider } from '../../core/tenancy/tenant-repository.provider';
import { Invite } from '../entities/invite.entity';
import { Membership } from '../entities/membership.entity';
import { User } from '../entities/user.entity';
import { InvitesController } from './invites.controller';
import { InvitesService } from './invites.service';

@Module({
  imports: [
    AuthModule,
    TypeOrmModule.forFeature([Invite, Membership, User]),
  ],
  controllers: [InvitesController],
  providers: [InvitesService, tenantRepositoryProvider(Invite)],
})
export class InvitesModule {}
