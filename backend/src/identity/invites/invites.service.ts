import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { AuthService } from '../../core/auth/auth.service';
import {
  hashPassword,
  randomToken,
  sha256,
} from '../../core/auth/crypto.util';
import { AuthTokens } from '../../core/auth/token.types';
import { Role } from '../../core/rbac/role.enum';
import { InjectTenantRepo } from '../../core/tenancy/tenant-repository.provider';
import { TenantContext } from '../../core/tenancy/tenant-context';
import { TenantScopedRepository } from '../../core/tenancy/tenant-scoped.repository';
import { Invite } from '../entities/invite.entity';
import { Membership } from '../entities/membership.entity';
import { User } from '../entities/user.entity';
import { AcceptInviteDto } from './dto/accept-invite.dto';
import { CreateInviteDto } from './dto/create-invite.dto';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

@Injectable()
export class InvitesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly auth: AuthService,
    private readonly tenant: TenantContext,
    @InjectTenantRepo(Invite)
    private readonly invites: TenantScopedRepository<Invite>,
    @InjectRepository(Invite)
    private readonly invitesRaw: Repository<Invite>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Membership)
    private readonly memberships: Repository<Membership>,
  ) {}

  /** FR-TEN-3: Owner/Admin invites by email. Returns the raw token once. */
  async create(dto: CreateInviteDto, invitedById: string) {
    const email = dto.email.toLowerCase().trim();

    const existingUser = await this.users.findOne({ where: { email } });
    if (existingUser) {
      const already = await this.memberships.findOne({
        where: { userId: existingUser.id, orgId: this.tenant.orgId },
      });
      if (already) {
        throw new ConflictException('That user is already in this org');
      }
    }
    const pending = await this.invites.findOne({
      where: { email, acceptedAt: IsNull() },
    });
    if (pending && pending.expiresAt.getTime() > Date.now()) {
      throw new ConflictException('An invite for that email is already pending');
    }

    const rawToken = randomToken();
    const invite = await this.invites.save({
      email,
      role: dto.role,
      tokenHash: sha256(rawToken),
      invitedById,
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      acceptedAt: null,
    });

    return {
      id: invite.id,
      email: invite.email,
      role: invite.role,
      expiresAt: invite.expiresAt,
      token: rawToken, // surfaced once; the caller emails the link
    };
  }

  list(): Promise<Invite[]> {
    return this.invites.find({ order: { createdAt: 'DESC' } });
  }

  async revoke(id: string): Promise<void> {
    await this.invites.findOneOrFail({ where: { id } });
    await this.invites.deleteById(id);
  }

  /**
   * FR-TEN-3: accept an invite. Public + cross-tenant by design, so it uses
   * unscoped repos and resolves the org from the token, not from a session.
   * Single-use: stamping acceptedAt inside the transaction prevents replay.
   */
  async accept(dto: AcceptInviteDto): Promise<AuthTokens> {
    const invite = await this.invitesRaw.findOne({
      where: { tokenHash: sha256(dto.token) },
    });
    if (!invite) {
      throw new NotFoundException('Invite not found');
    }
    if (invite.acceptedAt) {
      throw new BadRequestException('This invite has already been used');
    }
    if (invite.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('This invite has expired');
    }

    const { userId, orgId } = await this.dataSource.transaction(
      async (manager) => {
        let user = await manager.findOne(User, {
          where: { email: invite.email },
        });
        if (!user) {
          if (!dto.name || !dto.password) {
            throw new BadRequestException(
              'name and password are required to create your account',
            );
          }
          user = await manager.save(
            manager.create(User, {
              email: invite.email,
              name: dto.name,
              passwordHash: await hashPassword(dto.password),
            }),
          );
        }

        const existing = await manager.findOne(Membership, {
          where: { userId: user.id, orgId: invite.orgId },
        });
        if (!existing) {
          await manager.save(
            manager.create(Membership, {
              orgId: invite.orgId,
              userId: user.id,
              role: invite.role as Role,
            }),
          );
        }

        // Single-use: lock the invite atomically with the join.
        const claimed = await manager.update(
          Invite,
          { id: invite.id, acceptedAt: IsNull() },
          { acceptedAt: new Date() },
        );
        if (claimed.affected === 0) {
          throw new BadRequestException('This invite has already been used');
        }

        return { userId: user.id, orgId: invite.orgId };
      },
    );

    return this.auth.createSession(userId, orgId);
  }
}
