async function logAudit(
  db,
  actor,
  { action, entityType, entityId = null, summary, metadata = {} }
) {
  try {
    const actorId = actor && actor.id ? actor.id : null;
    const actorName = actor
      ? actor.full_name || actor.name || 'Người dùng'
      : 'Hệ thống';
    const actorRole = actor && actor.role ? actor.role : 'system';

    let metadataJson = '{}';
    try {
      metadataJson = JSON.stringify(metadata && typeof metadata === 'object' ? metadata : {});
    } catch (_) {
      metadataJson = '{}';
    }

    await db.run(
      `INSERT INTO audit_logs (
        actor_id, actor_name, actor_role, action, entity_type, entity_id, summary, metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [actorId, actorName, actorRole, action, entityType, entityId, summary, metadataJson]
    );
  } catch (err) {
    console.error('[AuditLog Error]', err.message);
  }
}

module.exports = {
  logAudit,
};
