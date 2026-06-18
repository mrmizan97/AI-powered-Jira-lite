import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { Membership } from '../../identity/entities/membership.entity';
import { Organization } from '../../identity/entities/organization.entity';
import { User } from '../../identity/entities/user.entity';
import { Role } from '../rbac/role.enum';
import { hashPassword, sha256, verifyPassword } from './crypto.util';
import { RefreshToken } from './entities/refresh-token.entity';
import { LoginDto } from './dto/login.dto';
import { SignupDto } from './dto/signup.dto';
import {
  AccessTokenPayload,
  AuthTokens,
  RefreshTokenPayload,
} from './token.types';

@Injectable()
export class AuthService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Membership)
    private readonly memberships: Repository<Membership>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokens: Repository<RefreshToken>,
  ) {}

  /** FR-TEN-1: sign up creates a user + org; the signer becomes Owner. */
  async signup(dto: SignupDto): Promise<AuthTokens> {
    const email = dto.email.toLowerCase().trim();
    if (await this.users.findOne({ where: { email } })) {
      throw new ConflictException('An account with this email already exists');
    }

    const { user, membership } = await this.dataSource.transaction(
      async (manager) => {
        const user = await manager.save(
          manager.create(User, {
            email,
            name: dto.name,
            passwordHash: await hashPassword(dto.password),
          }),
        );
        const org = await manager.save(
          manager.create(Organization, {
            name: dto.orgName,
            slug: await this.uniqueSlug(manager, dto.orgName),
          }),
        );
        const membership = await manager.save(
          manager.create(Membership, {
            orgId: org.id,
            userId: user.id,
            role: Role.Owner,
          }),
        );
        return { user, membership };
      },
    );

    return this.issueTokens(user, membership);
  }

  /** FR-TEN-2: authenticate and mint an org-scoped token pair. */
  async login(dto: LoginDto): Promise<AuthTokens> {
    const email = dto.email.toLowerCase().trim();
    const user = await this.users.findOne({ where: { email } });
    // Run the hash compare even when the user is missing to blunt timing oracles.
    const ok = await verifyPassword(
      dto.password,
      user?.passwordHash ??
        '$2a$12$0000000000000000000000000000000000000000000000000000',
    );
    if (!user || !ok) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const memberships = await this.memberships.find({
      where: { userId: user.id },
    });
    if (memberships.length === 0) {
      throw new UnauthorizedException('This account has no organization access');
    }

    let membership: Membership;
    if (dto.orgId) {
      const match = memberships.find((m) => m.orgId === dto.orgId);
      if (!match) {
        throw new UnauthorizedException('No access to the requested organization');
      }
      membership = match;
    } else if (memberships.length === 1) {
      membership = memberships[0];
    } else {
      throw new BadRequestException(
        'Multiple organizations — specify orgId to sign in',
      );
    }

    return this.issueTokens(user, membership);
  }

  /** FR-TEN-2: rotate refresh tokens; reuse of a rotated token is rejected. */
  async refresh(rawToken: string): Promise<AuthTokens> {
    let payload: RefreshTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<RefreshTokenPayload>(rawToken, {
        secret: this.config.get<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const stored = await this.refreshTokens.findOne({
      where: { tokenHash: sha256(rawToken) },
    });
    if (!stored || stored.revokedAt || stored.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Refresh token is no longer valid');
    }

    const user = await this.users.findOne({ where: { id: payload.sub } });
    const membership = await this.memberships.findOne({
      where: { userId: payload.sub, orgId: payload.orgId },
    });
    if (!user || !membership) {
      throw new UnauthorizedException('Refresh token is no longer valid');
    }

    const tokens = await this.issueTokens(user, membership);
    // Mark the old token rotated (revoked) and link to its successor.
    const next = await this.refreshTokens.findOne({
      where: { tokenHash: sha256(tokens.refreshToken) },
    });
    stored.revokedAt = new Date();
    stored.replacedById = next?.id ?? null;
    await this.refreshTokens.save(stored);

    return tokens;
  }

  /** Revoke a refresh token (logout). Idempotent. */
  async logout(rawToken: string): Promise<void> {
    const stored = await this.refreshTokens.findOne({
      where: { tokenHash: sha256(rawToken) },
    });
    if (stored && !stored.revokedAt) {
      stored.revokedAt = new Date();
      await this.refreshTokens.save(stored);
    }
  }

  /** Profile for the current principal — used by the frontend after login. */
  async me(userId: string, orgId: string) {
    const user = await this.users.findOne({ where: { id: userId } });
    const membership = await this.memberships.findOne({
      where: { userId, orgId },
      relations: { organization: true },
    });
    if (!user || !membership) {
      throw new UnauthorizedException();
    }
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      org: {
        id: membership.organization.id,
        name: membership.organization.name,
        slug: membership.organization.slug,
      },
      role: membership.role,
    };
  }

  /** Mint a session for an existing user+membership (e.g. after accepting an invite). */
  async createSession(userId: string, orgId: string): Promise<AuthTokens> {
    const user = await this.users.findOne({ where: { id: userId } });
    const membership = await this.memberships.findOne({
      where: { userId, orgId },
    });
    if (!user || !membership) {
      throw new UnauthorizedException('Cannot start a session');
    }
    return this.issueTokens(user, membership);
  }

  private async issueTokens(
    user: User,
    membership: Membership,
  ): Promise<AuthTokens> {
    const accessPayload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      orgId: membership.orgId,
      role: membership.role,
    };
    const jti = randomUUID();
    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
      orgId: membership.orgId,
      jti,
    };

    const accessToken = await this.jwt.signAsync(accessPayload, {
      secret: this.config.get<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.config.get<string>('JWT_ACCESS_TTL') ?? '15m',
    } as JwtSignOptions);
    const refreshToken = await this.jwt.signAsync(refreshPayload, {
      secret: this.config.get<string>('JWT_REFRESH_SECRET'),
      expiresIn: this.config.get<string>('JWT_REFRESH_TTL') ?? '7d',
    } as JwtSignOptions);

    const decoded = this.jwt.decode(refreshToken) as { exp: number };
    await this.refreshTokens.save(
      this.refreshTokens.create({
        id: jti,
        userId: user.id,
        orgId: membership.orgId,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(decoded.exp * 1000),
      }),
    );

    return { accessToken, refreshToken };
  }

  private async uniqueSlug(
    manager: EntityManager,
    name: string,
  ): Promise<string> {
    const base =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'org';
    // Probe a few suffixes; collisions are rare so this stays cheap.
    for (let i = 0; i < 5; i++) {
      const slug = i === 0 ? base : `${base}-${randomUUID().slice(0, 6)}`;
      const exists = await manager.findOne(Organization, { where: { slug } });
      if (!exists) return slug;
    }
    return `${base}-${randomUUID().slice(0, 8)}`;
  }
}
