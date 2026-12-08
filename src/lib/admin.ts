export const SUPER_ADMIN_EMAIL = 'deogratiasbentho8@gmail.com';

export function isSuperAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase() === SUPER_ADMIN_EMAIL);
}

export function hasTournamentAdminAccess(
  user: { id: string; email?: string | null } | null | undefined,
  tournamentCreatedBy: string
): boolean {
  if (!user) return false;
  return user.id === tournamentCreatedBy || isSuperAdminEmail(user.email);
}
