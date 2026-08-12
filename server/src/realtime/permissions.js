// Every capability check is server-side and deny-by-default (FR-18, FR-19, OWASP A01).
// `member` is the participant's record inside room.members at the moment the event
// arrives — never a role cached at connection time.

export const ROLES = ['admin', 'editor', 'viewer'];

export function isAdmin(member) {
  return member?.role === 'admin';
}

// Platform-level, not room-scoped — operates on the fresh user record itself
// (never a room's members map, never cached, never a JWT claim — same
// deny-by-default, re-fetch-every-time shape as isAdmin above, just keyed off
// the user instead of room membership). See server/src/routes/admin.js: every
// route there is built only on user/room metadata, never getDocState/
// snapshotProject/replay — a super admin has platform oversight, not code visibility.
export function isSuperAdmin(user) {
  return user?.platformRole === 'super_admin';
}

export function canEdit(room, member) {
  if (!room || !member) return false;
  if (room.closed) return false;
  if (member.role === 'admin') return true;
  if (room.docLocked) return false;
  return member.role === 'editor';
}

export function canView(room, member) {
  return Boolean(room && member && !room.closed);
}

export function canSpeak(room, member) {
  if (!canView(room, member)) return false;
  return !member.voiceRevoked;
}

export function canUseAi(room, member, userId) {
  if (!canView(room, member)) return false;
  const policy = room.aiPolicy || { enabled: true, allowedUserIds: null };
  if (!policy.enabled) return false;
  if (Array.isArray(policy.allowedUserIds) && !policy.allowedUserIds.includes(userId)) return false;
  return true;
}

export function soleAdmin(room, userId) {
  const admins = Object.entries(room.members || {}).filter(([, m]) => m.role === 'admin');
  return admins.length === 1 && admins[0][0] === userId;
}

// Whether the AI chat's proposed file edits apply directly to the shared
// project, or must still be explicitly accepted by a participant with edit
// rights. Admin-toggleable per room (default false — advisory-only).
export function aiAutoApplyEnabled(room) {
  return Boolean(room.aiPolicy?.autoApply);
}

// Superset restriction on top of canEdit: when breakout mode is active, a file
// belonging to a specific group can only be edited by that group's members (or
// an admin). Every file not listed in any group, or breakout mode being off,
// is unaffected. Never grants rights canEdit wouldn't already grant — only
// ever narrows.
export function canEditFile(room, member, userId, path) {
  if (!canEdit(room, member)) return false;
  const breakout = room.breakout;
  if (!breakout?.active) return true;
  if (member.role === 'admin') return true;
  const group = breakout.groups.find((g) => g.path === path);
  if (!group) return true;
  return group.memberUserIds.includes(userId);
}
