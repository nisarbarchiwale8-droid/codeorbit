// Thin wrapper so every admin action is logged the same way (FR-40).
export async function logAdminAction(store, roomId, { actorId, actorName, action, targetId, targetName, detail }) {
  return store.appendAudit(roomId, { actorId, actorName, action, targetId, targetName, detail: detail || '' });
}
