import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Membership } from '../../identity/entities/membership.entity';
import { Organization } from '../../identity/entities/organization.entity';
import { User } from '../../identity/entities/user.entity';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RefreshToken } from './entities/refresh-token.entity';
import { JwtAccessStrategy } from './jwt-access.strategy';

/**
 * Authentication + token lifecycle (SRS: FR-TEN-1/2). Secrets/TTLs are read
 * per-sign call from ConfigService, so the JwtModule needs no global secret.
 */
@Module({
  imports: [
    PassportModule,
    JwtModule.register({}),
    TypeOrmModule.forFeature([User, Organization, Membership, RefreshToken]),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAccessStrategy],
  exports: [AuthService],
})
export class AuthModule {}
