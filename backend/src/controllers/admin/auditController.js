const { getDb } = require('../../config/db');

/**
 * GET /api/admin/audit-logs?action=&entity_type=&limit=100
 */
async function listAuditLogs(req, res, next) {
  try {
    const action = req.query.action ? String(req.query.action).trim() : '';
    const entityType = req.query.entity_type ? String(req.query.entity_type).trim() : '';
    const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : 100;
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(200, Math.floor(rawLimit)))
      : 100;

    const conditions = [];
    const params = [];

    if (action) {
      conditions.push('LOWER(action) LIKE ?');
      params.push(`%${action.toLowerCase()}%`);
    }
    if (entityType) {
      conditions.push('entity_type = ?');
      params.push(entityType);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit);

    const db = await getDb();
    const rows = await db.all(
      `SELECT id, actor_id, actor_name, actor_role, action, entity_type, entity_id, summary, metadata, created_at
       FROM audit_logs
       ${whereClause}
       ORDER BY created_at DESC, id DESC
       LIMIT ?`,
      params
    );

    const logs = rows.map((row) => {
      let metadata = {};
      if (row.metadata) {
        try {
          metadata =
            typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata;
        } catch (_) {
          metadata = {};
        }
      }
      return {
        ...row,
        metadata,
      };
    });

    return res.json({ logs });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listAuditLogs,
};
