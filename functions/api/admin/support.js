import { adminError } from '../../_lib/admin.js';
const headers = { 'Cache-Control': 'no-store' };
const fail = (status) => new Response(null, { status, headers });
const validId = (id) => Number.isSafeInteger(id) && id > 0;
const validGroup = (id) => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
function validName(value) {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= 48 &&
    !/[\p{Cc}\p{Cf}]/u.test(value)
  );
}

// Each change is a single statement. Reuse the target group's current public name.
function mutation(db, method, data) {
  const { id, action, supporterId, nickname, cents, at } = data;
  if (method === 'DELETE') return validId(id) && db.prepare('DELETE FROM donations WHERE id=?').bind(id);
  if (method === 'PATCH' && action === 'rename') {
    if (!validGroup(supporterId) || !validName(nickname)) return;
    return db
      .prepare('UPDATE donations SET nickname=? WHERE supporter_id=?')
      .bind(nickname.trim(), supporterId);
  }
  if (method === 'PATCH' && action === 'merge') {
    const target = data.target;
    if (!validGroup(supporterId) || !validGroup(target) || target === supporterId) return;
    return db
      .prepare(
        `UPDATE donations SET supporter_id=?,nickname=(SELECT nickname FROM donations WHERE supporter_id=? LIMIT 1)
 WHERE supporter_id=? AND EXISTS (SELECT 1 FROM donations WHERE supporter_id=?)`,
      )
      .bind(target, target, supporterId, target);
  }
  if (
    action !== undefined ||
    !validId(cents) ||
    cents > 999999999 ||
    !validId(at) ||
    at > Date.now() + 60000 ||
    typeof data.isPublic !== 'boolean'
  )
    return;
  if (method === 'PATCH' && !validId(id)) return;
  let group = null,
    name = null,
    existing = null;
  if (data.isPublic) {
    if (supporterId) {
      if (!validGroup(supporterId)) return;
      group = existing = supporterId;
    } else {
      if (!validName(nickname)) return;
      group = crypto.randomUUID();
      name = nickname.trim();
    }
  }
  const values = `SELECT ?, COALESCE(?, (SELECT nickname FROM donations WHERE supporter_id=? LIMIT 1)), ?, ?
 WHERE ? IS NULL OR EXISTS (SELECT 1 FROM donations WHERE supporter_id=?)`;
  const args = [group, name, existing, cents, at, existing, existing];
  if (method === 'POST')
    return db
      .prepare('INSERT INTO donations(supporter_id,nickname,amount_cents,donated_at) ' + values)
      .bind(...args);
  return db
    .prepare(
      `UPDATE donations SET (supporter_id,nickname,amount_cents,donated_at)=(
 SELECT ?,COALESCE(?,(SELECT nickname FROM donations WHERE supporter_id=? LIMIT 1)),?,?)
 WHERE (? IS NULL OR EXISTS (SELECT 1 FROM donations WHERE supporter_id=?)) AND id=?`,
    )
    .bind(...args, id);
}
export async function onRequest({ request, env }) {
  const error = await adminError(request, env);
  if (error) return error;
  const { method } = request,
    db = env.USAGE_DB;
  if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(method))
    return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, POST, PATCH, DELETE' } });
  try {
    if (method === 'GET') {
      const { results } = await db
        .prepare(
          'SELECT id,supporter_id AS supporterId,nickname,amount_cents AS cents,donated_at AS at FROM donations ORDER BY donated_at DESC,id DESC',
        )
        .all();
      return Response.json({ rows: results }, { headers });
    }
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return fail(415);
    let data;
    try {
      data = await request.json();
    } catch {
      return fail(400);
    }
    if (!data || typeof data !== 'object') return fail(400);
    const stmt = mutation(db, method, data);
    if (!stmt) return fail(400);
    const { meta } = await stmt.run();
    return meta.changes ? new Response(null, { status: 204, headers }) : fail(404);
  } catch {
    return fail(503);
  }
}
