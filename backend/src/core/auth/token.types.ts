import { Role } from '../rbac/role.enum';

/** Decoded access-token payload. orgId+role make every request tenant-scoped. */
export interface AccessTokenPayload {
  sub: string; // userId
  email: string;
  orgId: string;
  role: Role;
}

/** Decoded refresh-token payload. jti ties it to a refresh_tokens row. */
export interface RefreshTokenPayload {
  sub: string; // userId
  orgId: string;
  jti: string;
}

/** What the auth endpoints return to clients. */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}
