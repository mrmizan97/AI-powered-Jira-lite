/**
 * Roles a member can hold within an organization (SRS: FR-TEN-4).
 * Ordered by authority — used for "at least this role" checks.
 */
export enum Role {
  Owner = 'owner',
  Admin = 'admin',
  Member = 'member',
}

/** Higher number = more authority. */
export const ROLE_RANK: Record<Role, number> = {
  [Role.Owner]: 3,
  [Role.Admin]: 2,
  [Role.Member]: 1,
};

/** True if `held` satisfies `required` (equal or more authority). */
export function roleSatisfies(held: Role, required: Role): boolean {
  return ROLE_RANK[held] >= ROLE_RANK[required];
}
